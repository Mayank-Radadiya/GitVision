"use client";

import { useEffect, useRef, useState } from "react";
import { FileCode2, GitBranch } from "lucide-react";
import type { PreviewCitation, PreviewFile } from "./preview-data";

interface PreviewCodePaneProps {
  file: PreviewFile;
  files: ReadonlyArray<PreviewFile>;
  onSelectFile: (fileId: PreviewFile["id"]) => void;
  activeCitation: PreviewCitation | null;
  secondaryCitations: ReadonlyArray<PreviewCitation>;
  compactFileStrip?: boolean;
}

export function PreviewCodePane({
  file,
  files,
  onSelectFile,
  activeCitation,
  secondaryCitations,
  compactFileStrip = false,
}: PreviewCodePaneProps) {
  const activeMatchesFile = activeCitation?.fileId === file.id;
  const stripRef = useRef<HTMLDivElement>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || !compactFileStrip) return;
    const update = () => {
      setCanScrollRight(
        strip.scrollWidth - strip.scrollLeft - strip.clientWidth > 2,
      );
    };
    update();
    strip.addEventListener("scroll", update, { passive: true });
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(strip);
    return () => {
      strip.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, [compactFileStrip, files.length]);

  const citationBadge = activeMatchesFile
    ? activeCitation.start === activeCitation.end
      ? `L${activeCitation.start}`
      : `L${activeCitation.start}–${activeCitation.end}`
    : null;

  return (
    <div className="bg-[var(--hero-surface-inset)] flex min-w-0 flex-1 flex-col">
      {compactFileStrip ? (
        <div className="border-border bg-card relative border-b lg:hidden">
          <div
            ref={stripRef}
            className="scrollbar-none flex gap-1.5 overflow-x-auto px-3 py-2"
            aria-label="Sample files"
          >
            {files.map((item) => {
              const isSelected = item.id === file.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectFile(item.id)}
                  className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 font-mono text-[11px] whitespace-nowrap transition-colors duration-150 ${
                    isSelected
                      ? "border-[var(--hero-accent-border)] bg-[var(--hero-accent-muted)] font-medium text-[var(--hero-accent)]"
                      : "border-border bg-[var(--hero-surface-elevated)] text-muted-foreground hover:border-[var(--hero-border-strong)] hover:text-foreground"
                  }`}
                >
                  <FileCode2 aria-hidden="true" className="size-3.5 shrink-0" />
                  {item.name}
                </button>
              );
            })}
          </div>
          {canScrollRight ? (
            <div
              aria-hidden="true"
              className="from-card pointer-events-none absolute inset-y-0 right-0 w-9 bg-linear-to-l to-transparent"
            />
          ) : null}
        </div>
      ) : null}

      {/* File header */}
      <div className="border-border bg-card flex h-11 items-center justify-between gap-2 border-b px-4 font-mono text-[11px]">
        <span className="flex min-w-0 items-center gap-2 font-medium">
          <FileCode2
            aria-hidden="true"
            className="size-3.5 shrink-0 text-[var(--hero-accent)]"
          />
          <span className="text-foreground truncate">{file.name}</span>
          {citationBadge ? (
            <span className="inline-flex shrink-0 items-center rounded border border-[var(--hero-accent-border)] bg-[var(--hero-accent-muted)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--hero-accent)] tabular-nums">
              {citationBadge}
            </span>
          ) : null}
        </span>
        <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-[10.5px]">
          <GitBranch aria-hidden="true" className="size-3" />
          {file.branch}
        </span>
      </div>

      {/* File path sub-bar */}
      <div className="border-border/70 text-muted-foreground flex h-8 items-center justify-between gap-2 border-b px-4 font-mono text-[10px]">
        <span className="truncate">{file.path}</span>
        <span className="hidden shrink-0 sm:inline">{file.language}</span>
      </div>

      {/* Pre-tokenized source viewer */}
      <div className="min-w-0 flex-1 overflow-x-auto py-2.5">
        <pre className="font-mono text-[11px] leading-[20px] sm:text-[11.5px]">
          <code>
            {file.lines.map((line) => {
              const inActive =
                activeMatchesFile &&
                line.number >= activeCitation.start &&
                line.number <= activeCitation.end;
              const inSecondary =
                !inActive &&
                secondaryCitations.some(
                  (citation) =>
                    citation.fileId === file.id &&
                    line.number >= citation.start &&
                    line.number <= citation.end,
                );

              return (
                <span
                  key={line.number}
                  className={`block min-w-max pr-4 pl-3 transition-colors duration-150 ${
                    inActive
                      ? "hero-line-cited-active"
                      : inSecondary
                        ? "hero-line-cited"
                        : ""
                  }`}
                >
                  <span
                    className={`mr-3.5 inline-block w-5 text-right select-none tabular-nums ${
                      inActive
                        ? "font-semibold text-[var(--hero-accent)]"
                        : "hero-syntax-lineno"
                    }`}
                  >
                    {line.number}
                  </span>
                  {line.tokens.map((token, idx) => (
                    <span
                      key={idx}
                      className={`hero-syntax-${token.tone ?? "plain"}`}
                    >
                      {token.text}
                    </span>
                  ))}
                  {line.tokens.length === 0 ? " " : null}
                  {"\n"}
                </span>
              );
            })}
          </code>
        </pre>
      </div>
    </div>
  );
}
