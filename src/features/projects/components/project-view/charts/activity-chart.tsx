"use client";

import { memo, useCallback, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { formatCount } from "@/shared/lib/format";
import {
  areaPathFor,
  buildGeometry,
  nearestIndexFromPx,
  smoothPath,
  xFor,
  yFor,
  type ActivityPoint,
} from "./activity-geometry";
import { useElementSize } from "./use-element-size";

export type { ActivityPoint };
const chartDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const fullDate = (day: string) =>
  new Date(day).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const chartWeekday = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  timeZone: "UTC",
});
const formatDate = (date: string) => chartDate.format(new Date(date));
const formatWeekday = (date: string) => chartWeekday.format(new Date(date));

interface ActivityChartProps {
  /** Dense ascending daily series for the visible window. */
  series: ActivityPoint[];
  /**
   * The preceding window of equal length, aligned by index.
   *
   * Drawn as a dashed ghost rather than a second colour: it is context for the
   * solid line, not a peer of it, and two saturated series would invite the
   * reader to compare them as equals.
   */
  prior?: ActivityPoint[];
  className?: string;
  height?: number;
}

function ActivityChart({
  series,
  prior,
  className,
  height = 220,
}: ActivityChartProps) {
  const { width, ref } = useElementSize();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const days = series.length;
  const base = buildGeometry({ width, height, series, prior });
  const inset = Math.min(
    10,
    ((base.plot.right - base.plot.left) / Math.max(days, 1)) * 0.25,
  );
  const geometry = {
    ...base,
    plot: {
      ...base.plot,
      left: base.plot.left + inset,
      right: base.plot.right - inset,
    },
  };

  const currentPoints = series.map((point, index) => ({
    x: xFor(geometry, index, days),
    y: yFor(geometry, point.commits),
  }));
  const currentLinePath = smoothPath(currentPoints);
  const currentAreaPath = areaPathFor(geometry, currentLinePath, days);

  // The prior window is aligned by index from the end: it is always the same
  // length as the visible window, so the ghost line's x positions are the
  // visible window's x positions and only its values differ.
  const alignedPrior =
    prior && prior.length >= days ? prior.slice(prior.length - days) : [];
  const priorPoints =
    alignedPrior.length === days
      ? alignedPrior.map((point, index) => ({
          x: xFor(geometry, index, days),
          y: yFor(geometry, point.commits),
        }))
      : [];
  const priorPath = priorPoints.length > 0 ? smoothPath(priorPoints) : "";

  const handleMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width === 0 || days === 0) return;
      setActiveIndex(
        nearestIndexFromPx(geometry, event.clientX - rect.left, days),
      );
    },
    [days, geometry],
  );

  const step = useCallback(
    (delta: number | "start" | "end") => {
      setActiveIndex((current) => {
        if (days === 0) return null;
        if (delta === "start") return 0;
        if (delta === "end") return days - 1;
        // Entering the chart with no day selected starts at the most recent
        // end rather than the first: the newest day is what a reader arriving
        // at this chart is asking about.
        const baseIndex = current ?? days - 1;
        return Math.min(days - 1, Math.max(0, baseIndex + delta));
      });
    },
    [days],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      switch (event.key) {
        case "ArrowLeft":
          step(-1);
          break;
        case "ArrowRight":
          step(1);
          break;
        case "Home":
          step("start");
          break;
        case "End":
          step("end");
          break;
        default:
          return;
      }
      event.preventDefault();
    },
    [step],
  );

  if (days === 0) {
    return (
      <div
        className={cn(
          "text-muted-foreground flex items-center justify-center text-xs",
          className,
        )}
        style={{ height }}
      >
        No window to chart
      </div>
    );
  }

  const active = activeIndex === null ? null : series[activeIndex];
  const activePrior =
    activeIndex === null || alignedPrior.length !== days
      ? undefined
      : alignedPrior[activeIndex];
  const total = series.reduce((sum, point) => sum + point.commits, 0);
  const peak = Math.max(...series.map((point) => point.commits));
  const hasAnyCurrent = total > 0;

  return (
    <div className={cn("relative", className)}>
      <div
        ref={ref}
        role="group"
        aria-label="Commits per day. Use the left and right arrow keys to inspect individual days."
        tabIndex={0}
        onPointerMove={handleMove}
        onPointerDown={handleMove}
        onFocus={() => setActiveIndex(days - 1)}
        onPointerLeave={(event) => {
          if (document.activeElement !== event.currentTarget)
            setActiveIndex(null);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => setActiveIndex(null)}
        className="focus-visible:ring-ring/60 relative cursor-crosshair touch-pan-y rounded-md focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        <div className="relative w-full">
          <svg
            width="100%"
            className="block w-full"
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`${formatCount(total)} commits across ${days} days, peaking at ${formatCount(
              peak,
            )} in a day.`}
          >
            {geometry.ticks.map((tick) => (
              <line
                key={tick.value}
                x1={geometry.plot.left}
                x2={geometry.plot.right}
                y1={tick.y}
                y2={tick.y}
                stroke="currentColor"
                strokeWidth={1}
                strokeDasharray="2 4"
                className="text-border"
              />
            ))}

            {priorPath && (
              <path
                key={`prior-${days}-${total}`}
                d={priorPath}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.25}
                strokeLinecap="round"
                strokeDasharray="3 3"
                className="chart-area-enter text-[var(--overview-chart-previous,var(--muted-foreground))]"
              />
            )}

            {hasAnyCurrent && currentAreaPath && (
              <path
                key={`area-${days}-${total}`}
                d={currentAreaPath}
                fill="var(--ws-accent-soft)"
                fillOpacity={0.45}
                className="chart-area-enter"
              />
            )}

            {hasAnyCurrent && currentLinePath && (
              <path
                key={`line-${days}-${total}`}
                d={currentLinePath}
                data-series="current"
                pathLength={1}
                fill="none"
                stroke="var(--ws-accent-text)"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="chart-line-draw"
              />
            )}

            {/* Baseline last, so it draws cleanly over the area fill edge. */}
            <line
              x1={geometry.plot.left}
              x2={geometry.plot.right}
              y1={geometry.plot.baseline}
              y2={geometry.plot.baseline}
              stroke="currentColor"
              strokeWidth={1}
              className="text-border"
            />

            {active && activeIndex !== null && (
              <g>
                <line
                  x1={xFor(geometry, activeIndex, days)}
                  x2={xFor(geometry, activeIndex, days)}
                  y1={geometry.plot.top}
                  y2={geometry.plot.baseline}
                  stroke="currentColor"
                  strokeWidth={1}
                  strokeDasharray="2 3"
                  className="text-foreground/35"
                />
                <circle
                  cx={xFor(geometry, activeIndex, days)}
                  cy={yFor(geometry, active.commits)}
                  r={4.5}
                  fill="var(--card)"
                  stroke="var(--ws-accent-text)"
                  strokeWidth={2}
                />
              </g>
            )}
          </svg>

          {/* Y-axis labels outside the SVG so text never inherits plot scale. */}
          <div
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute top-0 right-0 font-mono text-[10px] tabular-nums"
            style={{ height }}
          >
            {geometry.ticks
              .filter((tick) => tick.label !== null)
              .map((tick) => (
                <span
                  key={tick.value}
                  className="absolute right-0 -translate-y-1/2"
                  style={{ top: tick.y }}
                >
                  {tick.label}
                </span>
              ))}
          </div>
        </div>

        {active && activeIndex !== null && (
          <div
            className={cn(
              "pointer-events-none absolute left-0 z-10 transition-transform duration-150 ease-out will-change-transform motion-reduce:transition-none",
              active.commits > geometry.axisMax / 2 ? "bottom-6" : "top-1",
            )}
            style={{
              transform: `translate3d(${Math.max(
                Math.min(width / 2, 130),
                Math.min(
                  width - Math.min(width / 2, 130),
                  xFor(geometry, activeIndex, days),
                ),
              )}px, 0, 0) translateX(-50%)`,
              maxWidth: width,
            }}
          >
            <div className="chart-tooltip-enter bg-popover text-popover-foreground max-w-full rounded-lg border border-[var(--ws-border-strong)] px-2.5 py-1.5 text-[11px] shadow-md">
              <span className="font-mono font-semibold tabular-nums">
                {formatCount(active.commits)}
              </span>
              <span className="text-muted-foreground">
                {" "}
                {active.commits === 1 ? "commit" : "commits"}
              </span>
              <span className="text-muted-foreground">
                {" · "}
                {fullDate(active.date)} UTC
              </span>
              {activePrior && (
                <span className="text-muted-foreground font-mono tabular-nums">
                  <br />
                  Previous {fullDate(activePrior.date)} UTC ·{" "}
                  {activePrior.commits}{" "}
                  {activePrior.commits === 1 ? "commit" : "commits"}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      <span className="sr-only" aria-live="polite" role="status">
        {active
          ? `${fullDate(active.date)} UTC: ${formatCount(active.commits)} ${
              active.commits === 1 ? "commit" : "commits"
            }${activePrior ? `, ${formatCount(activePrior.commits)} on ${fullDate(activePrior.date)} UTC` : ""}`
          : ""}
      </span>

      <div className="text-muted-foreground relative mt-2 h-4 font-mono text-[10px] tabular-nums">
        {geometry.xTickIndices.map((index) => (
          <span
            key={index}
            className="absolute whitespace-nowrap"
            style={{
              left: xFor(geometry, index, days),
              transform: index === 0 ? undefined : "translateX(-50%)",
            }}
          >
            {days <= 7
              ? formatWeekday(series[index]!.date)
              : formatDate(series[index]!.date)}
          </span>
        ))}
      </div>
    </div>
  );
}

export { ActivityChart };
export default memo(ActivityChart);
