"use client";

import { useEffect, useRef } from "react";
import {
  animate,
  m,
  useInView,
  useMotionValue,
  useTransform,
} from "framer-motion";
import { ArrowUpRight, Github } from "lucide-react";
import { trpc } from "@/src/lib/trpc/client";
import { GITHUB_REPO_URL } from "../landing-header/constants";
import { STATS_DATA } from "./constants";
import { HeroReveal, useHeroMotion } from "./hero-motion";
import { HERO_MOTION as T } from "./motion-tokens";

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const full = new Intl.NumberFormat("en-US");
const formatCount = (value: number) => compact.format(Math.floor(value));

/** A real aggregate; undefined means unavailable, never zero. */
export function HeroStatCounter({
  value,
  label,
  loading = false,
}: {
  value: number | undefined;
  label: string;
  loading?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true });
  const hasAnimated = useRef(false);
  const count = useMotionValue(value ?? 0);
  const display = useTransform(count, formatCount);
  const { reducedMotion, ready } = useHeroMotion();
  const available =
    typeof value === "number" && Number.isFinite(value) && value >= 0;
  const final = available ? formatCount(value) : "—";

  useEffect(() => {
    if (!available) return;
    if (!ready || reducedMotion || hasAnimated.current) {
      count.set(value);
      return;
    }
    if (!inView) return;
    hasAnimated.current = true;
    count.set(0);
    const controls = animate(count, value, { duration: T.count, ease: T.ease });
    return () => controls.stop();
  }, [available, count, inView, ready, reducedMotion, value]);

  return (
    <div
      ref={ref}
      className="min-w-0 px-2 py-2 text-center sm:flex sm:items-baseline sm:gap-2 sm:px-4 sm:py-2.5 sm:text-left"
    >
      <span className="sr-only">
        {available ? full.format(value) : loading ? "Loading" : "Unavailable"}{" "}
        {label}
      </span>
      <div
        aria-hidden="true"
        className="text-foreground mx-auto flex h-6 items-center justify-center font-mono text-base font-semibold tracking-tight tabular-nums sm:mx-0 sm:min-w-[3ch] sm:justify-start"
      >
        {available ? (
          <m.span>{reducedMotion ? final : display}</m.span>
        ) : loading ? (
          <span className="bg-muted h-4 w-9 rounded" />
        ) : (
          <span>—</span>
        )}
      </div>
      <span
        aria-hidden="true"
        className="text-muted-foreground mt-0.5 block text-[10px] leading-4 font-medium sm:mt-0 sm:whitespace-nowrap sm:text-[11px]"
      >
        {label}
      </span>
    </div>
  );
}

export function HeroStats() {
  // Keep the server-prefetched query key and existing freshness policy intact.
  const { data: stats, isLoading } = trpc.project.getPublicStats.useQuery(
    undefined,
    { staleTime: 300_000, refetchOnWindowFocus: false },
  );

  return (
    <HeroReveal order={5} className="mx-auto mt-2.5 flex justify-center">
      <div className="hero-stats-rail flex w-full max-w-[34rem] flex-col items-center sm:w-auto sm:max-w-none sm:flex-row sm:items-center">
        <div className="divide-border grid w-full grid-cols-3 divide-x sm:flex sm:w-auto sm:items-center">
          {STATS_DATA.map((stat) => (
            <HeroStatCounter
              key={stat.key}
              value={stats?.[stat.key]}
              label={stat.label}
              loading={isLoading}
            />
          ))}
        </div>
        <span
          aria-hidden="true"
          className="bg-border block h-px w-full shrink-0 sm:mx-2 sm:h-5 sm:w-px"
        />
        <a
          href={GITHUB_REPO_URL}
          className="hero-btn-ghost my-0.5 inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-3.5 font-mono text-[11px] whitespace-nowrap sm:my-0"
        >
          <Github
            aria-hidden="true"
            className="hero-btn-icon size-3.5 transition-colors duration-150"
          />
          View on GitHub
          <ArrowUpRight aria-hidden="true" className="size-3 opacity-70" />
        </a>
      </div>
    </HeroReveal>
  );
}
