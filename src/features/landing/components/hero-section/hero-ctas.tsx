"use client";

import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";
import { HeroReveal } from "./hero-motion";

export function HeroCtas() {
  return (
    <HeroReveal
      order={4}
      className="mx-auto mt-1.5 flex max-w-xl flex-col justify-center gap-2.5 sm:flex-row sm:items-center sm:gap-3"
    >
      <Link
        href="/sign-up"
        className="hero-btn-primary group inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold tracking-[-0.01em] sm:w-auto"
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
        className="hero-btn-secondary group inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-medium sm:w-auto"
      >
        <span
          aria-hidden="true"
          className="hero-btn-icon bg-muted text-muted-foreground flex size-5 items-center justify-center rounded-full transition-colors duration-150"
        >
          <Play className="size-2.5 translate-x-[0.5px] fill-current" />
        </span>
        See how it works
      </Link>
    </HeroReveal>
  );
}
