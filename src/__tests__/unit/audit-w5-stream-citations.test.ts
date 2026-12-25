import { describe, expect, it, vi } from "vitest";
import { guardModelStream } from "@/src/features/chat/lib/stream-guard";
import {
  normalizeSourcePath,
  resolveSourceCitation,
  safeSourcePaths,
  sourceCitationHref,
} from "@/src/features/chat/lib/citations";
import { trimMessagesForRequest } from "@/src/features/chat/lib/request-messages";
import {
  chatRequestSchema,
  MAX_CHAT_MESSAGE_CHARS,
} from "@/src/lib/validation/schemas";
import {
  isChatAccountForeignKeyError,
  parseChatError,
} from "@/src/shared/lib/chat-errors";

describe("stream failure and cancellation refunds", () => {
  it("turns a rejected source into a visible error after refunding", async () => {
    const refund = vi.fn(async () => {});
    const error = new Error("connection reset");
    const source = new ReadableStream<{ type: string }>({
      start(controller) {
        controller.error(error);
      },
    });
    const reader = guardModelStream(source, {
      requestSignal: new AbortController().signal,
      onRefund: refund,
    }).getReader();
    expect((await reader.read()).value).toEqual({ type: "error", error });
    expect(refund).toHaveBeenCalledOnce();
    expect((await reader.read()).done).toBe(true);
  });

  it("refunds and releases a pending upstream read on consumer cancellation", async () => {
    const refund = vi.fn(async () => {});
    const cancel = vi.fn();
    const source = new ReadableStream<{ type: string }>({ cancel });
    const reader = guardModelStream(source, {
      requestSignal: new AbortController().signal,
      onRefund: refund,
    }).getReader();
    const pending = reader.read();
    await reader.cancel("navigation");
    expect((await pending).done).toBe(true);
    expect(refund).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledWith("navigation");
  });
});

describe("citations remain repository paths", () => {
  const files = ["/src/auth.ts", "packages/auth module.ts", "docs/why?#.md"];
  it.each(["src/auth.ts:12", "src/auth.ts:L12", "src/auth.ts#L12"])(
    "resolves %s against retrieved sources",
    (text) => {
      expect(resolveSourceCitation(text, files)).toEqual({
        file: "/src/auth.ts",
        line: 12,
        endLine: 12,
      });
    },
  );
  it("preserves exact filenames and encodes their URL characters", () => {
    const citation = resolveSourceCitation("docs/why?#.md", files)!;
    expect(sourceCitationHref("project", citation)).toBe(
      "/code-viewer/project?file=docs%2Fwhy%3F%23.md",
    );
    expect(
      sourceCitationHref(
        "project",
        resolveSourceCitation("packages/auth module.ts#L2-L9", files)!,
      ),
    ).toBe("/code-viewer/project?file=packages%2Fauth%20module.ts&line=2-9");
  });
  it.each([
    "missing.ts:1",
    "src/auth.ts:0",
    "src/auth.ts:9-2",
    "src/auth.ts:9007199254740992",
    "https://evil.test/src/auth.ts:3",
    "../src/auth.ts:2",
  ])("rejects invented or invalid citation %s", (text) => {
    expect(resolveSourceCitation(text, files)).toBeNull();
  });
  it("deduplicates normalized paths without discarding the actual stored path", () => {
    expect(
      safeSourcePaths([
        "/src/auth.ts",
        "./src/auth.ts",
        "src/auth.ts",
        null,
        "//evil.test/path",
        "src/../secret",
        "javascript:alert(1)",
      ]),
    ).toEqual(["/src/auth.ts"]);
    expect(normalizeSourcePath("src/\u0000bad.ts")).toBeNull();
  });
});

describe("request and error recovery contracts", () => {
  it("lets a follow-up through when the last generated answer exceeds the input cap", () => {
    const messages = [
      { role: "user", content: "Explain" },
      { role: "assistant", content: "a".repeat(MAX_CHAT_MESSAGE_CHARS + 1) },
      { role: "user", content: "And the API?" },
    ];
    const bounded = trimMessagesForRequest(messages);
    expect(bounded).toEqual([messages[2]]);
    expect(chatRequestSchema.safeParse({ messages: bounded }).success).toBe(
      true,
    );
  });
  it("keeps a long transcript within both request limits", () => {
    const messages = Array.from({ length: 150 }, () => ({
      role: "user",
      content: "a".repeat(15000),
    }));
    expect(
      chatRequestSchema.safeParse({
        messages: trimMessagesForRequest(messages),
      }).success,
    ).toBe(true);
  });
  it("recognizes only known account FK failures, even under a cyclic cause", () => {
    expect(
      isChatAccountForeignKeyError({
        cause: {
          code: "23503",
          constraint: "project_chats_user_id_users_id_fk",
        },
      }),
    ).toBe(true);
    expect(
      isChatAccountForeignKeyError({
        code: "23503",
        constraint: "chat_messages_chat_id_project_chats_id_fk",
      }),
    ).toBe(false);
    const cyclic = { cause: null as unknown };
    cyclic.cause = cyclic;
    expect(isChatAccountForeignKeyError(cyclic)).toBe(false);
  });
  it("ignores inherited error codes and offers account/save retries", () => {
    expect(parseChatError('{"code":"constructor"}')?.code).toBe("network");
    expect(parseChatError('{"code":"account_not_ready"}')).toMatchObject({
      retryable: true,
      title: "Account setup in progress",
    });
    expect(parseChatError('{"code":"save_failed"}')).toMatchObject({
      retryable: true,
      title: "Reply could not be saved",
    });
  });
  it("keeps provider abort failures visible while hiding explicit client stops", () => {
    expect(
      parseChatError(
        '{"code":"timeout","message":"Provider aborted after a timeout"}',
      ),
    ).toMatchObject({ code: "timeout", retryable: true });
    expect(
      parseChatError(new DOMException("Stopped", "AbortError")),
    ).toBeNull();
    expect(parseChatError("The operation was aborted.")).toBeNull();
    expect(parseChatError('{"code":"aborted"}')).toBeNull();
  });
});
