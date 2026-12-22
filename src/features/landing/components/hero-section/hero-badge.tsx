import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { HeroReveal } from "./hero-motion";

export function HeroBadge() {
  return (
    <HeroReveal order={0} className="mb-2.5 flex justify-center sm:mb-3">
      <Link
        href="#features"
        className="hero-badge-chip border-border hover:border-[var(--hero-border-strong)] group inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-full border py-1.5 pr-4 pl-2 text-xs leading-5 transition-colors duration-150"
      >
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--hero-accent-border)] bg-[var(--hero-accent-muted)] px-2.5 py-0.5 font-mono text-[11px] font-medium tracking-tight text-[var(--hero-accent)]">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-[var(--hero-dot-active)]"
          />
          GitVision 2.0
        </span>
        <span
          aria-hidden="true"
          className="bg-border hidden h-3.5 w-px sm:inline-block"
        />
        <span className="text-muted-foreground group-hover:text-foreground font-medium whitespace-nowrap transition-colors duration-150">
          <span className="sm:hidden">Hybrid Code Search</span>
          <span className="hidden sm:inline">
            Hybrid Vector &amp; Keyword Search
          </span>
        </span>
        <ArrowRight
          aria-hidden="true"
          className="text-muted-foreground group-hover:text-[var(--hero-accent)] size-3.5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
        />
      </Link>
    </HeroReveal>
  );
}
