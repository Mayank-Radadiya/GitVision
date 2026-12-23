"use client";

import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";
import { HeroReveal } from "./hero-motion";

export function HeroCtas() {
  return (
    <HeroReveal
      order={3}
      className="mx-auto mt-5 flex flex-wrap justify-center gap-2.5 sm:gap-3"
    >
      <Link
        href="/sign-up"
        className="hero-btn-primary group inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold tracking-[-0.01em] sm:px-6 sm:text-sm"
      >
        <span aria-hidden="true" className="hero-btn-sheen" />
        <span className="relative">Get started for free</span>
        <ArrowRight
          aria-hidden="true"
          className="relative size-4 transition-transform duration-150 group-hover:translate-x-0.5"
        />
      </Link>
      <Link
        href="#features"
        className="hero-btn-secondary group inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-xs font-medium sm:px-5 sm:text-sm"
      >
        <span
          aria-hidden="true"
          className="hero-btn-icon flex size-4 items-center justify-center text-[var(--hero-accent)] transition-colors duration-150"
        >
          <Play className="size-2.5 translate-x-[0.5px] fill-current" />
        </span>
        See how it works
      </Link>
    </HeroReveal>
  );
}
