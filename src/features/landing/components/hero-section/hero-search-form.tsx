"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Github, LoaderCircle } from "lucide-react";
import { HeroReveal } from "./hero-motion";
import { normalizeRepoUrl } from "./normalize-repo-url";

export function HeroSearchForm() {
  const [repoUrl, setRepoUrl] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitted = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.key !== "/" ||
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        submitted.current
      )
        return;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest(
            "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='dialog'], dialog",
          ))
      )
        return;
      if (
        document.querySelector(
          "dialog[open], [role='dialog'][aria-modal='true']:not([hidden])",
        )
      )
        return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitted.current) return;
    const result = normalizeRepoUrl(repoUrl);
    if (!result.ok) {
      setError(result.message);
      input.current?.focus();
      return;
    }
    submitted.current = true;
    setError("");
    setIsSubmitting(true);
    router.push(`/create-project?url=${encodeURIComponent(result.url)}`);
  }

  return (
    <HeroReveal order={4} className="mx-auto mt-5 max-w-[36rem] text-left">
      <form onSubmit={handleSubmit} aria-busy={isSubmitting} noValidate>
        <div className="mb-1 flex items-center justify-between px-1">
          <label
            htmlFor="hero-repo-url"
            className="text-muted-foreground text-xs font-medium"
          >
            Start with a repository
          </label>
          <span
            aria-hidden="true"
            className="text-muted-foreground hidden text-xs sm:inline"
          >
            Public GitHub URL or owner/repo
          </span>
        </div>

        <div
          className="hero-search border-border flex flex-wrap items-center gap-1.5 rounded-2xl border p-1.5 sm:flex-nowrap"
          data-invalid={!!error}
        >
          <div className="flex min-h-11 min-w-0 flex-1 items-center gap-3 pr-1 pl-2">
            <span
              aria-hidden="true"
              className="border-border text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg border bg-[var(--hero-surface-elevated)]"
            >
              <Github className="size-4" />
            </span>
            <input
              ref={input}
              id="hero-repo-url"
              name="url"
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="url"
              aria-describedby="hero-repo-feedback"
              aria-invalid={!!error}
              placeholder="github.com/owner/repository"
              value={repoUrl}
              onChange={(event) => {
                setRepoUrl(event.target.value);
                setError("");
              }}
              disabled={isSubmitting}
              className="text-foreground placeholder:text-muted-foreground min-h-11 min-w-0 flex-1 rounded-sm bg-transparent font-mono text-xs outline-none sm:text-[13px]"
            />
            <kbd
              aria-hidden="true"
              className="hero-keycap border-border text-muted-foreground hidden shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium md:inline-flex"
            >
              /
            </kbd>
          </div>

          <button
            type="submit"
            disabled={!repoUrl.trim() || isSubmitting}
            className="hero-btn-primary group flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-xs font-semibold tracking-[-0.01em] whitespace-nowrap sm:w-auto"
          >
            <span aria-hidden="true" className="hero-btn-sheen" />
            {isSubmitting ? (
              <>
                <LoaderCircle
                  aria-hidden="true"
                  className="relative size-4 animate-spin"
                />
                <span className="relative">Opening…</span>
              </>
            ) : (
              <>
                <span className="relative">Analyze repository</span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="relative size-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
              </>
            )}
          </button>
        </div>
        <p
          id="hero-repo-feedback"
          aria-live="polite"
          className="px-1 text-xs leading-4 font-medium text-[var(--hero-remove)] [&:not(:empty)]:mt-2"
        >
          {error}
        </p>
      </form>
    </HeroReveal>
  );
}
