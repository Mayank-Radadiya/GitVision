/**
 * Time-bucket grouping for conversation history rows.
 * Groups items into Today / Yesterday / Last 7 days / Earlier using calendar
 * day boundaries in the active runtime timezone (or UTC when supplied).
 */

export type DateGroupLabel = "Today" | "Yesterday" | "Last 7 days" | "Earlier";

const GROUP_ORDER: DateGroupLabel[] = [
  "Today",
  "Yesterday",
  "Last 7 days",
  "Earlier",
];

function startOfDay(date: Date, useUtc: boolean): number {
  if (useUtc) {
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  }
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function getDateGroupLabel(
  value: Date | string,
  now: Date = new Date(),
  options?: { useUtc?: boolean },
): DateGroupLabel {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "Earlier";

  const useUtc = options?.useUtc ?? false;
  const diffDays = Math.floor(
    (startOfDay(now, useUtc) - startOfDay(date, useUtc)) / 86_400_000,
  );

  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return "Last 7 days";
  return "Earlier";
}

export interface ChatDateGroup<T> {
  label: DateGroupLabel;
  items: T[];
}

export function groupChatsByDate<T extends { updatedAt: Date | string }>(
  items: T[],
  now: Date = new Date(),
  options?: { useUtc?: boolean },
): ChatDateGroup<T>[] {
  const buckets = new Map<DateGroupLabel, T[]>();
  for (const label of GROUP_ORDER) {
    buckets.set(label, []);
  }

  for (const item of items) {
    const label = getDateGroupLabel(item.updatedAt, now, options);
    buckets.get(label)!.push(item);
  }

  return GROUP_ORDER.map((label) => ({
    label,
    items: buckets.get(label)!,
  })).filter((group) => group.items.length > 0);
}
