import { describe, expect, it } from "vitest";
import {
  resolveProjectSyncStatus,
  STALE_RESYNC_AFTER_DAYS,
  STALE_RESYNC_AFTER_MS,
  NEVER_SYNCED_GRACE_MS,
} from "@/src/lib/project-status";
import { formatRelative, formatRelativeShort } from "@/shared/lib/format";

describe("formatRelative & formatRelativeShort", () => {
  const dec24_2026 = new Date("2026-12-24T12:00:00Z");

  it("does not round Apr 11, 2025 vs Dec 24, 2026 (622 days = 1.70y) up to 2y ago", () => {
    const apr11_2025 = new Date("2025-04-11T12:00:00Z");
    expect(formatRelative(apr11_2025, dec24_2026)).toBe("1 year ago");
    expect(formatRelativeShort(apr11_2025, dec24_2026)).toBe("1y ago");
  });

  it("truncates multi-year intervals instead of rounding up", () => {
    const twoPointNineYearsAgo = new Date(
      dec24_2026.getTime() - 2.9 * 365 * 86_400_000,
    );
    expect(formatRelative(twoPointNineYearsAgo, dec24_2026)).toBe("2 years ago");
    expect(formatRelativeShort(twoPointNineYearsAgo, dec24_2026)).toBe("2y ago");
  });

  it("clamps 360–364 day intervals to 11 months instead of 12 months", () => {
    const d363 = new Date(dec24_2026.getTime() - 363 * 86_400_000);
    expect(formatRelative(d363, dec24_2026)).toBe("11 months ago");
    expect(formatRelativeShort(d363, dec24_2026)).toBe("11mo ago");
  });

  it("handles future dates and invalid dates safely", () => {
    const inPointEightYears = new Date(
      dec24_2026.getTime() + 1.8 * 365 * 86_400_000,
    );
    expect(formatRelativeShort(inPointEightYears, dec24_2026)).toBe("in 1y");
    expect(formatRelative("not-a-date", dec24_2026)).toBe("—");
    expect(formatRelativeShort("not-a-date", dec24_2026)).toBe("—");
  });
});

describe("resolveProjectSyncStatus", () => {
  const now = new Date("2026-12-24T12:00:00Z");

  it("uses a single 30-day staleness threshold", () => {
    expect(STALE_RESYNC_AFTER_DAYS).toBe(30);
    expect(STALE_RESYNC_AFTER_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it("reports queued, syncing, and failed states explicitly", () => {
    expect(resolveProjectSyncStatus({ syncStatus: "queued", now })).toMatchObject({
      status: "queued",
      label: "Sync queued",
      isStale: false,
    });
    expect(resolveProjectSyncStatus({ syncStatus: "syncing", now })).toMatchObject({
      status: "syncing",
      label: "Syncing",
      isStale: false,
    });
    expect(
      resolveProjectSyncStatus({
        syncStatus: "failed",
        lastSyncError: "GitHub 403 rate limit",
        now,
      }),
    ).toMatchObject({
      status: "failed",
      label: "Sync failed",
      detail: "GitHub 403 rate limit",
      isStale: true,
      error: "GitHub 403 rate limit",
    });
  });

  it("never returns 'Stale · —' when lastSyncedAt is null", () => {
    const recentCreate = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    const oldCreate = new Date(now.getTime() - NEVER_SYNCED_GRACE_MS - 60_000);

    const withinGrace = resolveProjectSyncStatus({
      lastSyncedAt: null,
      createdAt: recentCreate,
      now,
    });
    expect(withinGrace.label).toBe("Not synced yet");
    expect(withinGrace.label).not.toContain("—");
    expect(withinGrace.isStale).toBe(false);

    const pastGrace = resolveProjectSyncStatus({
      lastSyncedAt: null,
      createdAt: oldCreate,
      now,
    });
    expect(pastGrace.status).toBe("stale");
    expect(pastGrace.label).toBe("Not synced yet");
    expect(pastGrace.label).not.toContain("—");
    expect(pastGrace.isStale).toBe(true);

    const noDates = resolveProjectSyncStatus({ lastSyncedAt: null, now });
    expect(noDates.label).toBe("Not synced yet");
    expect(noDates.label).not.toContain("—");
  });

  it("treats 29 days as ready and 30+ days as stale", () => {
    const d29 = new Date(now.getTime() - 29 * 86_400_000);
    const d30 = new Date(now.getTime() - 30 * 86_400_000);
    const justNow = new Date(now.getTime() - 10 * 60_000);

    expect(resolveProjectSyncStatus({ lastSyncedAt: justNow, now })).toMatchObject({
      status: "ready",
      label: "Synced just now",
      isStale: false,
    });
    expect(resolveProjectSyncStatus({ lastSyncedAt: d29, now })).toMatchObject({
      status: "ready",
      isStale: false,
    });
    expect(resolveProjectSyncStatus({ lastSyncedAt: d30, now })).toMatchObject({
      status: "stale",
      isStale: true,
    });
  });

  it("handles invalid date strings gracefully", () => {
    const res = resolveProjectSyncStatus({ lastSyncedAt: "invalid", now });
    expect(res.lastSyncedAt).toBeNull();
    expect(res.label).toBe("Not synced yet");
  });
});
