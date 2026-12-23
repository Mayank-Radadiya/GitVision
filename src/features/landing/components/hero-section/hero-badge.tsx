import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { HeroReveal } from "./hero-motion";

export function HeroBadge() {
  return (
    <HeroReveal order={0} className="mb-5 flex justify-center">
      <Link
        href="#features"
        className="hero-badge-chip border-border group inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-full border py-1.5 pr-4 pl-2 text-xs leading-5 transition-colors duration-150 hover:border-[var(--hero-border-strong)]"
      >
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--hero-accent-border)] bg-[var(--hero-accent-muted)] px-2.5 py-0.5 font-mono text-[11px] font-medium tracking-tight text-[var(--hero-accent)]">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-[var(--hero-dot-active)]"
          />
          GitVision 2.0
        </span>
        <span aria-hidden="true" className="bg-border h-3 w-px" />
        <span className="text-muted-foreground group-hover:text-foreground font-medium transition-colors duration-150">
          Hybrid code search
        </span>
        <ArrowRight
          aria-hidden="true"
          className="text-muted-foreground size-3.5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--hero-accent)]"
        />
      </Link>
    </HeroReveal>
  );
}
