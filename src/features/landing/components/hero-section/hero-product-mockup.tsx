"use client";

import { useState, type KeyboardEvent } from "react";
import { m } from "framer-motion";
import {
  ChevronDown,
  FileCode2,
  Folder,
  GitCommitHorizontal,
  MessageSquareText,
  Terminal,
} from "lucide-react";
import { useHeroMotion } from "./hero-motion";
import { HERO_MOTION as T } from "./motion-tokens";
import {
  PREVIEW_COMMITS,
  PREVIEW_FILES,
  PREVIEW_QUESTIONS,
  type PreviewCitation,
  type PreviewFile,
  type PreviewQuestion,
} from "./preview-data";
import { PreviewChatPane } from "./preview-chat-pane";
import { PreviewCodePane } from "./preview-code-pane";
import { PreviewCommitsPane } from "./preview-commits-pane";

type DesktopMode = "ask" | "commits";
type MobilePane = "ask" | "code" | "commits";

const DESKTOP_TABS: ReadonlyArray<{
  id: DesktopMode;
  label: string;
  icon: typeof MessageSquareText;
}> = [
  { id: "ask", label: "Ask Code", icon: MessageSquareText },
  { id: "commits", label: "Commits", icon: GitCommitHorizontal },
];

const MOBILE_TABS: ReadonlyArray<{
  id: MobilePane;
  label: string;
  icon: typeof MessageSquareText;
}> = [
  { id: "ask", label: "Ask Code", icon: MessageSquareText },
  { id: "code", label: "Code", icon: FileCode2 },
  { id: "commits", label: "Commits", icon: GitCommitHorizontal },
];

/** Formats visible citation ranges without claiming skipped lines. */
export function formatCitationStatus(
  citations: ReadonlyArray<{ start: number; end: number }>,
): string {
  if (citations.length === 0) return "indexing";
  const sorted = [...citations].sort(
    (a, b) => a.start - b.start || a.end - b.end,
  );
  const merged: Array<{ start: number; end: number }> = [
    { start: sorted[0].start, end: sorted[0].end },
  ];
  for (let i = 1; i < sorted.length; i += 1) {
    const next = sorted[i];
    const current = merged[merged.length - 1];
    if (next.start <= current.end + 1) {
      current.end = Math.max(current.end, next.end);
    } else {
      merged.push({ start: next.start, end: next.end });
    }
  }
  const ranges = merged.map((range) =>
    range.start === range.end
      ? `L${range.start}`
      : `L${range.start}–${range.end}`,
  );
  return `cited: ${ranges.join(", ")}`;
}

function handleTabKeyDown<T extends string>(
  event: KeyboardEvent<HTMLButtonElement>,
  items: ReadonlyArray<{ id: T }>,
  currentIndex: number,
  onSelect: (id: T) => void,
  idPrefix: string,
) {
  let nextIndex: number | null = null;
  if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % items.length;
  else if (event.key === "ArrowLeft")
    nextIndex = (currentIndex - 1 + items.length) % items.length;
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = items.length - 1;
  if (nextIndex === null) return;
  event.preventDefault();
  const next = items[nextIndex];
  onSelect(next.id);
  document.getElementById(`${idPrefix}-${next.id}`)?.focus();
}

export function HeroProductMockup() {
  const { reducedMotion } = useHeroMotion();
  const [mode, setMode] = useState<DesktopMode>("ask");
  const [askSubPane, setAskSubPane] = useState<"ask" | "code">("ask");
  const [activeFileId, setActiveFileId] =
    useState<PreviewFile["id"]>("code-chunker");
  const [activeQuestionId, setActiveQuestionId] =
    useState<PreviewQuestion["id"]>("scope");
  const [activeCitationIndex, setActiveCitationIndex] = useState(0);
  const [activeCommitId, setActiveCommitId] = useState<string>(
    PREVIEW_COMMITS[0].id,
  );

  const mobilePane: MobilePane = mode === "commits" ? "commits" : askSubPane;

  function selectMobilePane(pane: MobilePane) {
    if (pane === "commits") {
      setMode("commits");
    } else {
      setMode("ask");
      setAskSubPane(pane);
    }
  }

  const activeQuestion =
    PREVIEW_QUESTIONS.find((q) => q.id === activeQuestionId) ??
    PREVIEW_QUESTIONS[0];
  const activeFile =
    PREVIEW_FILES.find((f) => f.id === activeFileId) ?? PREVIEW_FILES[0];
  const activeCommit =
    PREVIEW_COMMITS.find((c) => c.id === activeCommitId) ?? PREVIEW_COMMITS[0];

  const activeCitation =
    activeQuestion.citations[activeCitationIndex] ??
    activeQuestion.citations[0] ??
    null;

  const fileCitations = activeQuestion.citations.filter(
    (c) => c.fileId === activeFile.id,
  );
  const citedFileNames = Array.from(
    new Set(
      activeQuestion.citations
        .map((c) => PREVIEW_FILES.find((f) => f.id === c.fileId)?.name)
        .filter((name): name is string => Boolean(name)),
    ),
  );
  const citedStatus =
    fileCitations.length > 0
      ? formatCitationStatus(fileCitations)
      : citedFileNames.length > 0
        ? `cited in ${citedFileNames.join(", ")}`
        : "indexing";

  function selectQuestion(questionId: PreviewQuestion["id"]) {
    const next = PREVIEW_QUESTIONS.find((q) => q.id === questionId);
    setActiveQuestionId(questionId);
    setActiveCitationIndex(0);
    if (next?.citations[0]) {
      setActiveFileId(next.citations[0].fileId);
    }
  }

  function focusCitation(index: number, citation: PreviewCitation) {
    setActiveCitationIndex(index);
    setActiveFileId(citation.fileId);
  }

  function clickCitation(index: number, citation: PreviewCitation) {
    setActiveCitationIndex(index);
    setActiveFileId(citation.fileId);
    setMode("ask");
    setAskSubPane("code");
  }

  const desktopIndex = DESKTOP_TABS.findIndex((t) => t.id === mode);
  const mobileIndex = MOBILE_TABS.findIndex((t) => t.id === mobilePane);

  return (
    <div className="relative mx-auto mt-3 max-w-[68rem]">
      <div className="hero-workbench-shell">
        <div
          role="region"
          aria-label="Interactive GitVision workspace preview"
          data-testid="hero-workbench"
          className="hero-workbench bg-card relative overflow-hidden rounded-[17px]"
        >
          {/* Window chrome */}
          <div
            data-testid="hero-titlebar"
            className="border-border bg-[var(--hero-surface-elevated)] flex min-h-12 flex-wrap items-center justify-between gap-2 border-b px-3.5 py-1 sm:flex-nowrap sm:px-4"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                aria-hidden="true"
                className="hidden items-center gap-1.5 sm:flex"
              >
                <span className="bg-[var(--hero-border-strong)] size-2.5 rounded-full opacity-75" />
                <span className="bg-[var(--hero-border-strong)] size-2.5 rounded-full opacity-55" />
                <span className="bg-[var(--hero-border-strong)] size-2.5 rounded-full opacity-40" />
              </div>
              <span
                aria-hidden="true"
                className="bg-border hidden h-4 w-px sm:block"
              />
              <Terminal
                aria-hidden="true"
                className="size-3.5 shrink-0 text-[var(--hero-accent)]"
              />
              <span className="text-foreground truncate font-mono text-[11px] font-medium">
                gitvision{" "}
                <span className="text-muted-foreground hidden font-normal sm:inline">
                  / acme
                </span>{" "}
                <span className="text-muted-foreground font-normal">
                  / web
                </span>
              </span>
            </div>

            {/* Desktop mode tablist (lg+) */}
            <div
              role="tablist"
              aria-label="Preview workspace mode"
              className="border-border bg-[var(--hero-surface-inset)] relative hidden rounded-lg border p-0.5 lg:grid lg:grid-cols-2"
            >
              <m.span
                aria-hidden="true"
                className="border-border bg-card pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-md border shadow-xs"
                initial={false}
                animate={{ x: `${desktopIndex * 100}%` }}
                transition={{
                  duration: reducedMotion ? 0 : 0.18,
                  ease: T.ease,
                }}
              />
              {DESKTOP_TABS.map((tab, index) => {
                const Icon = tab.icon;
                const selected = tab.id === mode;
                return (
                  <button
                    key={tab.id}
                    id={`desktop-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setMode(tab.id)}
                    onKeyDown={(event) =>
                      handleTabKeyDown(
                        event,
                        DESKTOP_TABS,
                        index,
                        setMode,
                        "desktop-tab",
                      )
                    }
                    className={`relative z-10 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md px-3.5 font-sans text-[11.5px] font-medium whitespace-nowrap transition-colors duration-150 ${
                      selected
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon
                      aria-hidden="true"
                      className={`size-3.5 shrink-0 ${
                        selected ? "text-[var(--hero-accent)]" : ""
                      }`}
                    />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <span className="border-border bg-card text-muted-foreground shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium">
              Sample workspace
            </span>
          </div>

          {/* Mobile & Tablet segmented bar (< lg) */}
          <div
            role="tablist"
            aria-label="Preview workspace pane"
            className="border-border bg-[var(--hero-surface-inset)] relative grid grid-cols-3 border-b p-1 lg:hidden"
          >
            <m.span
              aria-hidden="true"
              className="border-border bg-card pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-md border shadow-xs"
              initial={false}
              animate={{ x: `${mobileIndex * 100}%` }}
              transition={{
                duration: reducedMotion ? 0 : 0.18,
                ease: T.ease,
              }}
            />
            {MOBILE_TABS.map((tab, index) => {
              const Icon = tab.icon;
              const selected = tab.id === mobilePane;
              return (
                <button
                  key={tab.id}
                  id={`mobile-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectMobilePane(tab.id)}
                  onKeyDown={(event) =>
                    handleTabKeyDown(
                      event,
                      MOBILE_TABS,
                      index,
                      selectMobilePane,
                      "mobile-tab",
                    )
                  }
                  className={`relative z-10 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md px-2 font-sans text-[12px] font-medium whitespace-nowrap transition-colors duration-150 ${
                    selected
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon
                    aria-hidden="true"
                    className={`size-3.5 shrink-0 ${
                      selected ? "text-[var(--hero-accent)]" : ""
                    }`}
                  />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Single shared workspace DOM (no duplicate testids or panes across breakpoints) */}
          <div>
            {/* Ask Code / Code / Explorer view */}
            <div
              className={`${
                mode === "commits" ? "hidden" : "flex flex-col lg:flex-row"
              } lg:min-h-[388px]`}
            >
              {/* Explorer sidebar (lg+ only, accurately grouped) */}
              <div className="border-border bg-card hidden w-48 shrink-0 flex-col border-r p-3 lg:flex">
                <div className="text-muted-foreground mb-2.5 flex items-center justify-between px-1 font-mono text-[10px] font-medium tracking-[0.12em] uppercase">
                  <span>Files</span>
                  <span>TS</span>
                </div>
                <div className="space-y-3">
                  <div>
                    <div className="text-muted-foreground mb-1 flex items-center gap-1.5 px-1 font-mono text-[10.5px]">
                      <ChevronDown aria-hidden="true" className="size-3" />
                      <Folder aria-hidden="true" className="size-3.5" />
                      <span className="truncate">src / rag</span>
                    </div>
                    <div className="space-y-1">
                      {PREVIEW_FILES.filter((f) => f.id !== "chat-route").map(
                        (file) => {
                          const isSelected = file.id === activeFile.id;
                          return (
                            <button
                              key={file.id}
                              type="button"
                              data-testid={
                                isSelected ? "hero-selected-file" : undefined
                              }
                              data-selected={isSelected ? "true" : "false"}
                              aria-pressed={isSelected}
                              onClick={() => setActiveFileId(file.id)}
                              className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 text-left font-mono text-[11px] transition-colors duration-150 ${
                                isSelected
                                  ? "bg-[var(--hero-accent-muted)] font-medium text-[var(--hero-accent)] shadow-[inset_2px_0_0_var(--hero-accent)]"
                                  : "text-muted-foreground hover:bg-[var(--hero-surface-elevated)] hover:text-foreground"
                              }`}
                            >
                              <FileCode2
                                aria-hidden="true"
                                className="size-3.5 shrink-0"
                              />
                              <span className="min-w-0 flex-1 truncate">
                                {file.name}
                              </span>
                              {file.modified ? (
                                <span
                                  aria-hidden="true"
                                  className="hero-diff-mod shrink-0 text-[9.5px] font-semibold"
                                >
                                  M
                                </span>
                              ) : null}
                            </button>
                          );
                        },
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground mb-1 flex items-center gap-1.5 px-1 font-mono text-[10.5px]">
                      <ChevronDown aria-hidden="true" className="size-3" />
                      <Folder aria-hidden="true" className="size-3.5" />
                      <span className="truncate">app / api</span>
                    </div>
                    <div className="space-y-1">
                      {PREVIEW_FILES.filter((f) => f.id === "chat-route").map(
                        (file) => {
                          const isSelected = file.id === activeFile.id;
                          return (
                            <button
                              key={file.id}
                              type="button"
                              data-testid={
                                isSelected ? "hero-selected-file" : undefined
                              }
                              data-selected={isSelected ? "true" : "false"}
                              aria-pressed={isSelected}
                              onClick={() => setActiveFileId(file.id)}
                              className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 text-left font-mono text-[11px] transition-colors duration-150 ${
                                isSelected
                                  ? "bg-[var(--hero-accent-muted)] font-medium text-[var(--hero-accent)] shadow-[inset_2px_0_0_var(--hero-accent)]"
                                  : "text-muted-foreground hover:bg-[var(--hero-surface-elevated)] hover:text-foreground"
                              }`}
                            >
                              <FileCode2
                                aria-hidden="true"
                                className="size-3.5 shrink-0"
                              />
                              <span className="min-w-0 flex-1 truncate">
                                {file.name}
                              </span>
                            </button>
                          );
                        },
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="min-w-0 flex-1 lg:grid lg:grid-cols-[minmax(0,1.22fr)_minmax(0,0.92fr)]">
                <div
                  className={`${
                    mobilePane === "code" ? "flex" : "hidden"
                  } min-w-0 flex-col lg:flex`}
                >
                  <PreviewCodePane
                    file={activeFile}
                    files={PREVIEW_FILES}
                    onSelectFile={setActiveFileId}
                    activeCitation={activeCitation}
                    secondaryCitations={activeQuestion.citations}
                    compactFileStrip
                  />
                </div>
                <div
                  className={`${
                    mobilePane === "ask" ? "flex" : "hidden"
                  } min-w-0 flex-col lg:flex`}
                >
                  <PreviewChatPane
                    questions={PREVIEW_QUESTIONS}
                    activeQuestion={activeQuestion}
                    activeCitationIndex={activeCitationIndex}
                    onSelectQuestion={selectQuestion}
                    onFocusCitation={focusCitation}
                    onClickCitation={clickCitation}
                  />
                </div>
              </div>
            </div>

            {/* Commits view */}
            <div
              className={`${
                mode === "commits" ? "block" : "hidden"
              } lg:min-h-[388px]`}
            >
              <PreviewCommitsPane
                commits={PREVIEW_COMMITS}
                activeCommit={activeCommit}
                onSelectCommit={setActiveCommitId}
              />
            </div>
          </div>

          {/* Status bar */}
          <div
            data-testid="hero-status-bar"
            className="border-border bg-[var(--hero-surface-elevated)] text-muted-foreground flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t px-4 py-1.5 font-mono text-[10.5px]"
          >
            <span className="flex items-start gap-2 sm:items-center">
              <span
                aria-hidden="true"
                className="mt-[5px] size-1.5 shrink-0 rounded-full bg-[var(--hero-dot-active)] sm:mt-0"
              />
              <span>
                {mode === "commits"
                  ? `Sample workspace · ${activeCommit.sha} · ${PREVIEW_COMMITS.length} commits`
                  : `Sample workspace · ${activeFile.name} · ${citedStatus}`}
              </span>
            </span>
            <span className="hidden sm:inline">
              {mode === "commits"
                ? "Select a commit to inspect its diff"
                : "Select a file, question, or citation"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
