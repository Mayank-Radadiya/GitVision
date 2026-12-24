import { describe, expect, it } from "vitest";
import {
  activityBounds,
  buildActivity,
  readiness,
} from "@/features/projects/server/overview-logic";

const now = new Date("2026-01-03T10:12:00Z");
describe("overview UTC aggregates", () => {
  it.each([7, 30, 90] as const)(
    "fills %i dates including today and aligns both cutoffs",
    (days) => {
      const bounds = activityBounds(days, now);
      const result = buildActivity(
        days,
        bounds,
        [
          { date: "2026-01-03", commits: 2 },
          { date: bounds.previousStart.slice(0, 10), commits: 4 },
        ],
        6,
        6,
        null,
      );
      expect(result.series).toHaveLength(days);
      expect(result.priorSeries).toHaveLength(days);
      expect(result.series[0]).toBe(0);
      expect(result.series.at(-1)).toBe(2);
      expect(result.totals).toMatchObject({
        commitsInWindow: 2,
        priorWindowCommits: 4,
        activeDays: 1,
      });
      expect(result.deltaPercent).toBe(-50);
      expect(
        Date.parse(bounds.currentEnd) - Date.parse(bounds.previousEnd),
      ).toBe(days * 86400000);
    },
  );
  it("suppresses percentages for a zero denominator or incomplete import", () => {
    const b = activityBounds(7, now);
    expect(b.currentStart).toBe("2025-12-28T00:00:00.000Z");
    expect(buildActivity(7, b, [], 0, 0, null).deltaPercent).toBeNull();
    expect(
      buildActivity(7, b, [{ date: "2025-12-21", commits: 2 }], 100, 200, null)
        .deltaPercent,
    ).toBeNull();
  });
});
describe("verified index readiness", () => {
  const ready = {
    embeddingStatus: "completed",
    syncStatus: "ready",
    lastSyncedAt: now.toISOString(),
    asOf: now.toISOString(),
    hasError: false,
  };
  it("requires positive, complete, fresh coverage", () => {
    expect(readiness(ready, 1, 1).state).toBe("ready");
    expect(readiness(ready, 0, 0).canAskAI).toBe(false);
    expect(readiness(ready, 1, 0).state).toBe("needs-sync");
    expect(readiness(ready, 2, 1).state).toBe("needs-sync");
    expect(
      readiness({ ...ready, lastSyncedAt: "2025-01-03T00:00:00Z" }, 1, 1).state,
    ).toBe("needs-sync");
    expect(
      readiness({ ...ready, embeddingStatus: "partial" }, 2, 1),
    ).toMatchObject({ state: "partial", canAskAI: true });
    expect(readiness({ ...ready, embeddingStatus: "failed" }, 1, 1).state).toBe(
      "error",
    );
    expect(readiness({ ...ready, syncStatus: "queued" }, 1, 1).state).toBe(
      "syncing",
    );
  });
});
