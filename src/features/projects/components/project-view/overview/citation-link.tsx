"use client";

import { memo } from "react";
import { FileCode2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";

export function formatFileLocation(
  path: string,
  line?: number | null,
  endLine?: number | null,
): string {
  const cleanPath = path.trim();
  if (typeof line !== "number" || !Number.isFinite(line) || line < 1) {
    return cleanPath;
  }
  const start = Math.floor(line);
  if (
    typeof endLine === "number" &&
    Number.isFinite(endLine) &&
    Math.floor(endLine) > start
  ) {
    return `${cleanPath}:${start}-${Math.floor(endLine)}`;
  }
  return `${cleanPath}:${start}`;
}

export interface CitationLinkProps {
  path: string;
  line?: number | null;
  endLine?: number | null;
  label?: string;
  onOpenFile?: (
    path: string,
    line?: number | null,
    endLine?: number | null,
  ) => void;
  className?: string;
}

function CitationLink({
  path,
  line,
  endLine,
  label,
  onOpenFile,
  className,
}: CitationLinkProps) {
  const location = formatFileLocation(path, line, endLine);
  const accessibleLocation =
    typeof line === "number" && line >= 1
      ? typeof endLine === "number" && endLine > line
        ? `${path}, lines ${Math.floor(line)} to ${Math.floor(endLine)}`
        : `${path}, line ${Math.floor(line)}`
      : path;

  if (!onOpenFile) {
    return (
      <code
        className={cn(
          "border-border bg-[var(--ws-surface-inset)] text-muted-foreground inline-flex max-w-full items-center gap-1 rounded-[var(--gv-radius-sm)] border px-1.5 py-0.5 font-mono text-[11px] leading-4 break-all",
          className,
        )}
      >
        <FileCode2 className="size-3 shrink-0 opacity-75" aria-hidden="true" />
        <span className="min-w-0 break-all">{label ?? location}</span>
      </code>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpenFile(path, line, endLine)}
      aria-label={`Open ${accessibleLocation} in Files`}
      title={`Open ${location} in Files`}
      className={cn(
        "border-border bg-[var(--ws-surface-inset)] text-[var(--ws-accent-text)] focus-visible:ring-ring inline-flex max-w-full items-center gap-1 rounded-[var(--gv-radius-sm)] border px-1.5 py-0.5 font-mono text-[11px] leading-4 break-all transition-colors duration-150 hover:border-[var(--ws-accent-border)] hover:underline focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none",
        className,
      )}
    >
      <FileCode2 className="size-3 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-all">{label ?? location}</span>
    </button>
  );
}

export { CitationLink };
export default memo(CitationLink);
