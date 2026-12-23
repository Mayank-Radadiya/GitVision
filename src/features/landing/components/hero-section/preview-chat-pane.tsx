"use client";

import { m } from "framer-motion";
import { ArrowUpRight, Quote } from "lucide-react";
import { useHeroMotion } from "./hero-motion";
import { HERO_MOTION as T } from "./motion-tokens";
import type { PreviewCitation, PreviewQuestion } from "./preview-data";

interface PreviewChatPaneProps {
  questions: ReadonlyArray<PreviewQuestion>;
  activeQuestion: PreviewQuestion;
  activeCitationIndex: number;
  onSelectQuestion: (questionId: PreviewQuestion["id"]) => void;
  onFocusCitation: (index: number, citation: PreviewCitation) => void;
  onClickCitation: (index: number, citation: PreviewCitation) => void;
}

export function PreviewChatPane({
  questions,
  activeQuestion,
  activeCitationIndex,
  onSelectQuestion,
  onFocusCitation,
  onClickCitation,
}: PreviewChatPaneProps) {
  const { reducedMotion } = useHeroMotion();

  return (
    <div className="border-border bg-card flex min-w-0 flex-col lg:border-l">
      {/* Pane header */}
      <div className="border-border flex h-11 items-center justify-between gap-2 border-b px-4">
        <span className="flex items-center gap-2 font-sans text-xs font-medium">
          <span
            aria-hidden="true"
            className="font-mono text-[11px] font-semibold text-[var(--hero-accent)]"
          >
            ›_
          </span>
          Ask about this code
        </span>
        <span className="text-muted-foreground font-mono text-[10.5px]">
          Gemini
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        {/* Clickable question chips */}
        <div
          className="mb-2.5 flex flex-wrap gap-1.5"
          aria-label="Sample questions"
        >
          {questions.map((question) => {
            const isSelected = question.id === activeQuestion.id;
            return (
              <button
                key={question.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectQuestion(question.id)}
                className={`inline-flex min-h-11 items-center rounded-full border px-3 font-sans text-[11.5px] font-medium transition-colors duration-150 ${
                  isSelected
                    ? "border-[var(--hero-accent-border)] bg-[var(--hero-accent-muted)] text-[var(--hero-accent)]"
                    : "border-border bg-[var(--hero-surface-elevated)] text-muted-foreground hover:border-[var(--hero-border-strong)] hover:text-foreground"
                }`}
              >
                {question.chip}
              </button>
            );
          })}
        </div>

        {/* Selected prompt */}
        <m.div
          key={`q-${activeQuestion.id}`}
          initial={false}
          animate={reducedMotion ? undefined : { opacity: [0.7, 1], y: [4, 0] }}
          transition={{ duration: T.feedback, ease: T.ease }}
          className="border-border bg-[var(--hero-surface-inset)] text-foreground mb-2.5 rounded-xl border px-3.5 py-2.5 text-xs leading-5 font-medium"
          data-testid="hero-demo-query"
        >
          {activeQuestion.prompt}
        </m.div>

        {/* Answer */}
        <div className="mb-2 flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex size-5 items-center justify-center rounded-md border border-[var(--hero-accent-border)] bg-[var(--hero-accent-muted)] text-[var(--hero-accent)]"
          >
            <Quote className="size-3" />
          </span>
          <span className="text-foreground font-sans text-xs font-semibold">
            Answer
          </span>
          <span className="text-muted-foreground ml-auto font-mono text-[10px]">
            {activeQuestion.citations.length} citations
          </span>
        </div>

        <m.p
          key={`a-${activeQuestion.id}`}
          initial={false}
          animate={reducedMotion ? undefined : { opacity: [0.65, 1], y: [4, 0] }}
          transition={{ duration: T.feedback, ease: T.ease }}
          className="text-foreground/95 text-[12.5px] leading-[1.7]"
          data-testid="hero-demo-answer"
        >
          {activeQuestion.answer}
        </m.p>

        {/* Bidirectional citation buttons */}
        <div
          className="mt-3 space-y-2"
          data-testid="hero-demo-citations"
        >
          {activeQuestion.citations.map((citation, index) => {
            const isActive = index === activeCitationIndex;
            return (
              <button
                key={`${activeQuestion.id}-${citation.label}`}
                type="button"
                aria-pressed={isActive}
                onMouseEnter={() => onFocusCitation(index, citation)}
                onFocus={() => onFocusCitation(index, citation)}
                onClick={() => onClickCitation(index, citation)}
                className={`group flex min-h-11 w-full items-center gap-2.5 rounded-lg border px-3 text-left font-mono text-[11px] transition-colors duration-150 ${
                  isActive
                    ? "border-[var(--hero-accent-border)] bg-[var(--hero-accent-muted)] text-[var(--hero-accent)]"
                    : "border-border bg-[var(--hero-surface-inset)] text-foreground hover:border-[var(--hero-border-strong)]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`size-1.5 shrink-0 rounded-full ${
                    isActive
                      ? "bg-[var(--hero-dot-active)]"
                      : "bg-[var(--hero-border-strong)]"
                  }`}
                />
                <span className="min-w-0 flex-1 truncate">{citation.label}</span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="size-3.5 shrink-0 opacity-75 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
