import { NextResponse } from "next/server";
import { logger } from "@/src/lib/logger";

/**
 * CSP violation collector for the report-only phase (M19, decision D-5).
 *
 * Browsers post here on their own — no user session, no CSRF token — because
 * the whole point is to catch the moment a page tried to load something the
 * policy does not name. That makes this an unauthenticated write endpoint, so
 * it is deliberately boring: it reads a bounded body, writes a line to the
 * log, and returns nothing. A violation report already contains attacker-
 * chosen strings, so nothing from the body is ever echoed back.
 *
 * The header is now `Content-Security-Policy` — enforcing, not report-only —
 * and this collector still receives reports. A blocked script produces a report
 * too, which is exactly the signal you want: it says the browser refused to run
 * something, not merely that it was allowed to try.
 */
export const dynamic = "force-dynamic";

/**
 * A real `csp-report` is a few hundred bytes. 16 KB leaves room for the
 * Reporting API's batch envelope and still refuses a body big enough to turn
 * an unauthenticated POST into a log-flooding or memory-exhaustion vector.
 */
const MAX_REPORT_BYTES = 16 * 1024;

type Violation = {
  documentUri?: string;
  blockedUri?: string;
  directive?: string;
  sourceFile?: string;
  lineNumber?: number;
};

const truncate = (value: unknown) =>
  typeof value === "string" ? value.slice(0, 512) : undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Stop consuming the stream as soon as its byte budget is exhausted. */
async function readBoundedBody(request: Request): Promise<string | null> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && Number(declaredLength) > MAX_REPORT_BYTES) {
    await request.body?.cancel().catch(() => undefined);
    return null;
  }
  if (!request.body) return "";

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > MAX_REPORT_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

/** Legacy body: `{ "csp-report": { ... } }`. */
function readLegacyReport(body: unknown): Violation[] {
  if (!isRecord(body) || !isRecord(body["csp-report"])) return [];
  const report = body["csp-report"];
  return [
    {
      documentUri: truncate(report["document-uri"]),
      blockedUri: truncate(report["blocked-uri"]),
      directive: truncate(report["violated-directive"]),
      sourceFile: truncate(report["source-file"]),
    },
  ];
}

/** Reporting API body: an array of `{ type: "csp-violation", body: {...} }`. */
function readReportsApi(body: unknown): Violation[] {
  if (!Array.isArray(body)) return [];
  return body.flatMap((entry) => {
    if (
      !isRecord(entry) ||
      entry.type !== "csp-violation" ||
      !isRecord(entry.body)
    )
      return [];
    const violation = entry.body;
    return [
      {
        documentUri: truncate(violation.documentURL),
        blockedUri: truncate(violation.blockedURL),
        directive: truncate(violation.effectiveDirective),
        sourceFile: truncate(violation.sourceFile),
        lineNumber:
          typeof violation.lineNumber === "number" &&
          Number.isSafeInteger(violation.lineNumber) &&
          violation.lineNumber >= 0
            ? violation.lineNumber
            : undefined,
      },
    ];
  });
}

export async function POST(request: Request) {
  let raw: string | null;
  try {
    raw = await readBoundedBody(request);
  } catch {
    logger.warn("[CSP] Dropped an unreadable violation report");
    return new NextResponse(null, { status: 204 });
  }

  // Over budget, or not JSON at all. Either way the caller gets the same
  // answer: a browser only needs a 2xx to stop retrying the report.
  if (raw === null) {
    logger.warn(
      `[CSP] Dropped an oversized violation report (limit ${MAX_REPORT_BYTES} bytes)`,
    );
    return new NextResponse(null, { status: 204 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    logger.warn("[CSP] Dropped a violation report that was not valid JSON");
    return new NextResponse(null, { status: 204 });
  }

  const violations = [...readLegacyReport(parsed), ...readReportsApi(parsed)];

  for (const violation of violations) {
    logger.warn(
      `[CSP] Violation: ${violation.directive ?? "unknown directive"} blocked ${violation.blockedUri ?? "unknown source"}`,
      {
        documentUri: violation.documentUri,
        blockedUri: violation.blockedUri,
        directive: violation.directive,
        sourceFile: violation.sourceFile,
        lineNumber: violation.lineNumber,
      },
    );
  }

  if (violations.length === 0) {
    logger.warn(
      "[CSP] Dropped a violation report with no recognisable violation",
    );
  }

  return new NextResponse(null, { status: 204 });
}
