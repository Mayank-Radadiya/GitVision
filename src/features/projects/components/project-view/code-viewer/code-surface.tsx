"use client";

/**
 * Code Surface — virtualized Shiki reading surface.
 *
 * Features:
 * - Virtualized lines for large files (@tanstack/react-virtual)
 * - Selectable code text (gutter stays non-selectable)
 * - Amber highlight for cited / `?line=` deep-link lines
 * - Line selection (click line number, Shift+click range) with floating bar:
 *   Explain, Copy, Copy link
 * - Word wrap toggle
 * - Find-in-file bar with match count and prev/next navigation
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Link2,
  MessageSquare,
  ShieldAlert,
  X,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { CHAT_TURN_COST } from "@/src/lib/credits-constants";
import {
  escapeHtml,
  getCachedHighlight,
  getHighlightCacheKey,
  highlightCode,
  isHighlighterReady,
} from "./highlight";
import { splitHighlightedLines } from "./utils";

export interface LineRange {
  start: number;
  end: number;
}

interface CodeSurfaceProps {
  content: string;
  language: string;
  theme: string;
  /** 1-based line to scroll to and highlight in amber (`?line=` or citation). */
  highlightLine?: number;
  /** Optional range highlight (from citations or outline click). */
  highlightRange?: LineRange | null;
  /** Monotonic trigger to re-scroll even when targeting the same line again. */
  highlightNonce?: number;
  /** Defer scroll measurement while the viewer tab is hidden (`display: none`). */
  isActive?: boolean;
  lineCount: number;
  wrap?: boolean;
  /** Skip Shiki tokenization for very large files so scrolling stays instant. */
  plainText?: boolean;
  findOpen?: boolean;
  onCloseFind?: () => void;
  selectedRange?: LineRange | null;
  onSelectRange?: (range: LineRange | null) => void;
  onExplainSelection?: (range: LineRange) => void;
  onFindRisksSelection?: (range: LineRange) => void;
  onCopyLinkToRange?: (range: LineRange) => void;
  className?: string;
}

const ROW_ESTIMATE = 22;
const OVERSCAN = 18;

function CodeSurface({
  content,
  language,
  theme,
  highlightLine,
  highlightRange,
  highlightNonce,
  isActive = true,
  lineCount,
  wrap = false,
  plainText = false,
  findOpen = false,
  onCloseFind,
  selectedRange = null,
  onSelectRange,
  onExplainSelection,
  onFindRisksSelection,
  onCopyLinkToRange,
  className,
}: CodeSurfaceProps) {
  const codeAreaRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const anchorLineRef = useRef<number | null>(null);

  const initialCacheKey = useMemo(
    () => getHighlightCacheKey(theme, language || "text", content),
    [content, language, theme],
  );
  const [highlightState, setHighlightState] = useState<{
    key: string;
    html: string;
  }>(() => ({
    key: initialCacheKey,
    html: getCachedHighlight(initialCacheKey) || "",
  }));
  const [isHighlighting, setIsHighlighting] = useState<boolean>(() => {
    if (plainText || !content || getCachedHighlight(initialCacheKey)) return false;
    return !isHighlighterReady();
  });

  // Never render stale HTML from a previous file when switching on a warm
  // Shiki highlighter: fall back to escaped plain lines until the new key lands.
  const cachedForCurrent = useMemo(
    () => (plainText ? "" : getCachedHighlight(initialCacheKey) || ""),
    [initialCacheKey, plainText],
  );
  const activeHighlightedHtml = plainText
    ? ""
    : cachedForCurrent ||
      (highlightState.key === initialCacheKey ? highlightState.html : "");

  const [findQuery, setFindQuery] = useState("");
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [copiedAction, setCopiedAction] = useState<"copy" | "link" | null>(null);

  useEffect(() => {
    if (plainText) {
      setIsHighlighting(false);
      return;
    }

    let cancelled = false;
    const cached = getCachedHighlight(initialCacheKey);

    if (cached) {
      setHighlightState({ key: initialCacheKey, html: cached });
      setIsHighlighting(false);
      return;
    }

    // Clear stale highlight while the new file tokenizes asynchronously.
    setHighlightState({ key: initialCacheKey, html: "" });
    if (!isHighlighterReady()) setIsHighlighting(true);

    async function highlight() {
      try {
        const html = await highlightCode(content, language, theme);
        if (!cancelled) {
          setHighlightState({ key: initialCacheKey, html });
          setIsHighlighting(false);
        }
      } catch {
        if (!cancelled) {
          setHighlightState({
            key: initialCacheKey,
            html: `<pre class="shiki"><code>${escapeHtml(content)}</code></pre>`,
          });
          setIsHighlighting(false);
        }
      }
    }

    void highlight();
    return () => {
      cancelled = true;
    };
  }, [content, initialCacheKey, language, plainText, theme]);

  useEffect(() => {
    if (findOpen) {
      requestAnimationFrame(() => findInputRef.current?.focus());
    } else {
      setFindQuery("");
      setActiveMatchIdx(0);
    }
  }, [findOpen]);

  const rawLines = useMemo(() => content.split("\n"), [content]);
  const highlighted = useMemo(
    () =>
      plainText || !activeHighlightedHtml
        ? {
            preStyle: {} as React.CSSProperties,
            lines: (content === "" ? [""] : rawLines).map(escapeHtml),
          }
        : splitHighlightedLines(activeHighlightedHtml, content),
    [activeHighlightedHtml, content, plainText, rawLines],
  );

  const matchLines = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return [] as number[];
    const matches: number[] = [];
    for (let i = 0; i < rawLines.length; i++) {
      if (rawLines[i]?.toLowerCase().includes(q)) {
        matches.push(i + 1);
      }
    }
    return matches;
  }, [findQuery, rawLines]);

  const matchLineSet = useMemo(() => new Set(matchLines), [matchLines]);
  const activeMatchLine =
    matchLines.length > 0
      ? matchLines[activeMatchIdx % matchLines.length]
      : null;

  const virtualizer = useVirtualizer({
    count: highlighted.lines.length,
    getScrollElement: () => codeAreaRef.current,
    estimateSize: () => ROW_ESTIMATE,
    overscan: OVERSCAN,
    measureElement: wrap
      ? (el) => el.getBoundingClientRect().height
      : undefined,
  });

  // Scroll to deep-linked or cited line once visible (and re-scroll when
  // repeated clicks carry a new `highlightNonce`).
  useEffect(() => {
    if (!isActive) return;
    const target = highlightRange?.start ?? highlightLine;
    if (!target || isHighlighting) return;
    if (target < 1 || target > highlighted.lines.length) return;
    const raf = requestAnimationFrame(() => {
      virtualizer.scrollToIndex(target - 1, { align: "center" });
    });
    return () => cancelAnimationFrame(raf);
  }, [
    highlightLine,
    highlightNonce,
    highlightRange?.start,
    highlighted.lines.length,
    isActive,
    isHighlighting,
    virtualizer,
  ]);

  // Scroll to active find match
  useEffect(() => {
    if (!activeMatchLine || isHighlighting) return;
    virtualizer.scrollToIndex(activeMatchLine - 1, { align: "center" });
  }, [activeMatchLine, isHighlighting, virtualizer]);

  const handleGutterClick = useCallback(
    (lineNum: number, shiftKey: boolean) => {
      if (!onSelectRange) return;
      if (shiftKey && anchorLineRef.current !== null) {
        const start = Math.min(anchorLineRef.current, lineNum);
        const end = Math.max(anchorLineRef.current, lineNum);
        onSelectRange({ start, end });
      } else {
        anchorLineRef.current = lineNum;
        if (
          selectedRange &&
          selectedRange.start === lineNum &&
          selectedRange.end === lineNum
        ) {
          onSelectRange(null);
        } else {
          onSelectRange({ start: lineNum, end: lineNum });
        }
      }
    },
    [onSelectRange, selectedRange],
  );

  const handleCopySelection = useCallback(async () => {
    if (!selectedRange) return;
    const text = rawLines
      .slice(selectedRange.start - 1, selectedRange.end)
      .join("\n");
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedAction("copy");
      setTimeout(() => setCopiedAction(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  }, [rawLines, selectedRange]);

  const handleCopyLink = useCallback(() => {
    if (!selectedRange || !onCopyLinkToRange) return;
    onCopyLinkToRange(selectedRange);
    setCopiedAction("link");
    setTimeout(() => setCopiedAction(null), 1500);
  }, [onCopyLinkToRange, selectedRange]);

  const jumpMatch = useCallback(
    (delta: number) => {
      if (matchLines.length === 0) return;
      setActiveMatchIdx(
        (prev) => (prev + delta + matchLines.length) % matchLines.length,
      );
    },
    [matchLines.length],
  );

  const isCitedLine = (lineNum: number): boolean => {
    if (highlightRange) {
      return lineNum >= highlightRange.start && lineNum <= highlightRange.end;
    }
    return highlightLine === lineNum;
  };

  const isSelectedLine = (lineNum: number): boolean => {
    if (!selectedRange) return false;
    return lineNum >= selectedRange.start && lineNum <= selectedRange.end;
  };

  if (isHighlighting) {
    return (
      <div
        role="status"
        className={cn("bg-background flex-1 space-y-2 p-4", className)}
      >
        <span className="sr-only">Highlighting {lineCount} lines…</span>
        {Array.from({ length: Math.min(Math.max(lineCount, 12), 20) }).map(
          (_, index) => (
            <div
              key={index}
              className="flex gap-4"
              style={{ opacity: Math.max(0.25, 1 - index * 0.04) }}
            >
              <div className="bg-muted h-4 w-8 animate-pulse rounded" />
              <div
                className="bg-muted/60 h-4 animate-pulse rounded"
                style={{ width: `${28 + ((index * 37) % 52)}%` }}
              />
            </div>
          ),
        )}
      </div>
    );
  }

  return (
    <div className={cn("bg-background relative flex min-h-0 flex-1 flex-col", className)}>
      {/* ─── Inline Find in File bar ───────────────────────────────────── */}
      {findOpen && (
        <div
          role="search"
          aria-label="Find in file"
          className="border-border bg-card flex shrink-0 items-center gap-1.5 border-b px-3 py-1.5"
        >
          <input
            ref={findInputRef}
            type="text"
            value={findQuery}
            onChange={(e) => {
              setFindQuery(e.target.value);
              setActiveMatchIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                onCloseFind?.();
              } else if (e.key === "Enter") {
                e.preventDefault();
                jumpMatch(e.shiftKey ? -1 : 1);
              }
            }}
            placeholder="Find in file…"
            className="bg-background border-border text-foreground placeholder:text-muted-foreground h-7 min-w-0 flex-1 max-w-xs rounded border px-2 font-mono text-xs outline-none focus:ring-1 focus:ring-ring"
          />
          <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">
            {findQuery.trim()
              ? matchLines.length > 0
                ? `${(activeMatchIdx % matchLines.length) + 1}/${matchLines.length}`
                : "0 matches"
              : ""}
          </span>
          <button
            type="button"
            aria-label="Previous match"
            disabled={matchLines.length === 0}
            onClick={() => jumpMatch(-1)}
            className="text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer rounded p-1 disabled:opacity-40"
          >
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next match"
            disabled={matchLines.length === 0}
            onClick={() => jumpMatch(1)}
            className="text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer rounded p-1 disabled:opacity-40"
          >
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Close find bar"
            onClick={onCloseFind}
            className="text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer rounded p-1"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ─── Floating selection action bar ─────────────────────────────── */}
      {selectedRange && (
        <div
          role="toolbar"
          aria-label="Selected line actions"
          className="border-border bg-card absolute right-3 bottom-3 z-20 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-1 rounded-md border px-2 py-1 shadow-sm"
        >
          <span className="text-muted-foreground mr-1 font-mono text-[11px] tabular-nums">
            {selectedRange.start === selectedRange.end
              ? `L${selectedRange.start}`
              : `L${selectedRange.start}–L${selectedRange.end}`}
          </span>
          {onExplainSelection && (
            <button
              type="button"
              onClick={() => onExplainSelection(selectedRange)}
              title={`Explain selected lines (${CHAT_TURN_COST} credit)`}
              className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors duration-150"
            >
              <MessageSquare className="h-3 w-3" aria-hidden="true" />
              Explain
            </button>
          )}
          {onFindRisksSelection && (
            <button
              type="button"
              onClick={() => onFindRisksSelection(selectedRange)}
              title={`Find AI-suggested risks (${CHAT_TURN_COST} credit)`}
              className="border-border bg-background text-foreground hover:bg-accent inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors duration-150"
            >
              <ShieldAlert className="h-3 w-3" aria-hidden="true" />
              Find risks
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopySelection()}
            className="text-foreground hover:bg-accent inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] transition-colors"
          >
            {copiedAction === "copy" ? (
              <Check className="text-gv-moss h-3 w-3" aria-hidden="true" />
            ) : (
              <Copy className="h-3 w-3" aria-hidden="true" />
            )}
            {copiedAction === "copy" ? "Copied" : "Copy"}
          </button>
          {onCopyLinkToRange && (
            <button
              type="button"
              onClick={handleCopyLink}
              className="text-foreground hover:bg-accent inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] transition-colors"
            >
              {copiedAction === "link" ? (
                <Check className="text-gv-moss h-3 w-3" aria-hidden="true" />
              ) : (
                <Link2 className="h-3 w-3" aria-hidden="true" />
              )}
              {copiedAction === "link" ? "Copied" : "Copy link"}
            </button>
          )}
          <button
            type="button"
            aria-label="Clear line selection"
            onClick={() => onSelectRange?.(null)}
            className="text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer rounded p-1"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ─── Virtualized Code Body ─────────────────────────────────────── */}
      <div
        ref={codeAreaRef}
        className="bg-background relative flex-1 overflow-auto font-mono antialiased [overscroll-behavior-x:contain]"
      >
        <div
          className={cn(
            "relative py-2.5 text-[12px] sm:text-[13px]",
            wrap ? "w-full" : "min-w-full w-max",
          )}
          style={{
            ...highlighted.preStyle,
            backgroundColor: "transparent",
            fontVariantLigatures: "none",
          }}
        >
          <div
            className={cn("relative", wrap ? "w-full" : "min-w-full")}
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map((item) => {
              const lineNum = item.index + 1;
              const cited = isCitedLine(lineNum);
              const selected = isSelectedLine(lineNum);
              const isMatch = matchLineSet.has(lineNum);
              const isCurrentMatch = activeMatchLine === lineNum;

              return (
                <div
                  key={item.key}
                  data-index={item.index}
                  ref={wrap ? virtualizer.measureElement : undefined}
                  data-line={lineNum}
                  className={cn(
                    "line absolute top-0 left-0 flex leading-[22px] transition-colors duration-150",
                    wrap ? "w-full" : "min-w-full",
                    cited && "bg-[var(--cv-cited-bg)]",
                    !cited && selected && "bg-[var(--cv-selected-bg)]",
                    !cited &&
                      !selected &&
                      isCurrentMatch &&
                      "bg-[var(--cv-cited-bg)]",
                    !cited &&
                      !selected &&
                      !isCurrentMatch &&
                      isMatch &&
                      "bg-[var(--cv-match-bg)]",
                  )}
                  style={{
                    minHeight: item.size,
                    transform: `translateY(${item.start}px)`,
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Select line ${lineNum}`}
                    onClick={(e) => handleGutterClick(lineNum, e.shiftKey)}
                    className={cn(
                      "text-muted-foreground/55 hover:text-foreground sticky left-0 z-10 w-12 shrink-0 cursor-pointer pr-3 text-right font-mono tabular-nums select-none outline-none focus-visible:ring-1 focus-visible:ring-ring",
                      cited
                        ? "bg-[var(--cv-cited-gutter)] text-[var(--cv-cited)] font-medium shadow-[inset_2px_0_0_var(--cv-cited-border)]"
                        : selected
                          ? "bg-[var(--cv-selected-gutter)] text-foreground font-medium shadow-[inset_2px_0_0_var(--cv-selected-border)]"
                          : "bg-background",
                    )}
                  >
                    {lineNum}
                  </button>
                  <span
                    className={cn(
                      "min-w-0 flex-1 pl-2 pr-8 select-text",
                      wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre",
                    )}
                    dangerouslySetInnerHTML={{
                      __html: highlighted.lines[item.index] ?? "",
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export default memo(CodeSurface);
