"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, GitBranch, Github, LoaderCircle } from "lucide-react";
import { HeroReveal } from "./hero-motion";
import { normalizeRepoUrl } from "./normalize-repo-url";

const EXAMPLE_REPOS = ["facebook/react", "vercel/next.js"] as const;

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
    <HeroReveal order={3} className="mx-auto mt-3.5 max-w-[38rem] text-left">
      <form onSubmit={handleSubmit} aria-busy={isSubmitting} noValidate>
        <div className="mb-1 flex items-center justify-between px-1">
          <label
            htmlFor="hero-repo-url"
            className="text-muted-foreground font-mono text-[10px] font-medium tracking-[0.12em] uppercase"
          >
            Start with a repository
          </label>
          <span
            aria-hidden="true"
            className="text-muted-foreground hidden font-mono text-[10px] sm:inline"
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
              className="border-border bg-[var(--hero-surface-elevated)] text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg border"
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
      </form>

      <div className="text-muted-foreground relative mt-0.5 flex min-h-11 flex-wrap items-center justify-center gap-x-1 gap-y-1 text-[11px] sm:justify-start">
        <p
          id="hero-repo-feedback"
          aria-live="polite"
          className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-xs leading-4 font-medium sm:justify-start"
          style={{ color: error ? "var(--hero-remove)" : undefined }}
        >
          {error}
        </p>
        <span
          className="hidden pl-1 font-mono text-[11px] sm:inline"
          style={{ visibility: error ? "hidden" : "visible" }}
        >
          Try:
        </span>
        {EXAMPLE_REPOS.map((repo) => (
          <button
            key={repo}
            style={{ visibility: error ? "hidden" : "visible" }}
            type="button"
            disabled={isSubmitting}
            className="hero-btn-ghost inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 font-mono text-[11px] disabled:opacity-60"
            onClick={() => {
              setRepoUrl(`https://github.com/${repo}`);
              setError("");
              input.current?.focus();
            }}
          >
            <GitBranch
              aria-hidden="true"
              className="hero-btn-icon size-3 shrink-0 transition-colors duration-150"
            />
            {repo}
            <ArrowUpRight aria-hidden="true" className="size-3 opacity-60" />
          </button>
        ))}
      </div>
    </HeroReveal>
  );
}
