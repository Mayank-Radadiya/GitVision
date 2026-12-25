"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/shared/components/ui/chart";
import type { ChartWindowDays } from "@/features/dashboard/types/dashboard.types";

const chartConfig = {
  commits: {
    label: "Commits",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig;

/** Parse a `YYYY-MM-DD` UTC key without local timezone shifting. */
function parseUtcDay(dateStr: string): Date {
  const parts = dateStr.split("-").map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(Date.UTC(parts[0]!, parts[1]! - 1, parts[2]!));
  }
  return new Date(dateStr);
}

function formatUtcAxisLabel(dateStr: string, days: ChartWindowDays): string {
  const d = parseUtcDay(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  if (days === 7) {
    return d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
  }
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatUtcFullDate(
  value: Date | string | null | undefined,
): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function CommitChartPlot({
  chartData,
  days,
  reduced,
  yAxisWidth,
}: {
  chartData: { date: string; commits: number }[];
  days: ChartWindowDays;
  reduced: boolean;
  yAxisWidth: number;
}) {
  return (
    <ChartContainer config={chartConfig} className="aspect-auto h-40 w-full">
      <BarChart
        data={chartData}
        margin={{ top: 8, right: 6, left: 0, bottom: 0 }}
      >
        <CartesianGrid
          vertical={false}
          strokeDasharray="3 3"
          strokeOpacity={0.5}
        />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={days === 7 ? 8 : 24}
          tickFormatter={(value: string) => formatUtcAxisLabel(value, days)}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
          tickMargin={6}
          width={yAxisWidth}
          tickFormatter={(value: number) => value.toLocaleString("en-US")}
        />
        <ChartTooltip
          cursor={{ fill: "rgb(59 130 246 / 0.1)" }}
          content={
            <ChartTooltipContent
              indicator="line"
              labelFormatter={(label) =>
                formatUtcFullDate(
                  typeof label === "string" ? parseUtcDay(label) : null,
                ) ?? String(label ?? "")
              }
            />
          }
        />
        <Bar
          dataKey="commits"
          fill="var(--color-commits)"
          radius={[5, 5, 0, 0]}
          maxBarSize={days === 7 ? 28 : 16}
          isAnimationActive={!reduced}
          animationDuration={220}
        />
      </BarChart>
    </ChartContainer>
  );
}
