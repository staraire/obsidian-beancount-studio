import type { RecurringFrequency, ScheduledTransaction } from "../types";

export interface DueOccurrence {
  schedule: ScheduledTransaction;
  dueDate: string; // YYYY-MM-DD
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function formatUtcDate(year: number, monthIndex0: number, day: number): string {
  const dt = new Date(Date.UTC(year, monthIndex0, day));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addMonthsClamped(year: number, monthIndex0: number, day: number, deltaMonths: number): string {
  const totalMonths = year * 12 + monthIndex0 + deltaMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDay);
  return formatUtcDate(targetYear, targetMonth, clampedDay);
}

/**
 * Advances a YYYY-MM-DD date string by one interval of the given frequency.
 * Uses UTC date math with month-end clamping (e.g. 2026-01-31 + monthly -> 2026-02-28).
 */
export function advanceDate(dateStr: string, frequency: RecurringFrequency): string {
  const m = ISO_DATE_RE.exec(dateStr.trim());
  if (!m) return dateStr.trim();
  const year = Number(m[1]);
  const month0 = Number(m[2]) - 1;
  const day = Number(m[3]);

  switch (frequency) {
    case "daily":
      return formatUtcDate(year, month0, day + 1);
    case "weekly":
      return formatUtcDate(year, month0, day + 7);
    case "monthly":
      return addMonthsClamped(year, month0, day, 1);
    case "quarterly":
      return addMonthsClamped(year, month0, day, 3);
    case "yearly":
      return addMonthsClamped(year, month0, day, 12);
  }
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Returns all due occurrences on or before `asOfDate` (and `<= endDate` if defined),
 * sorted chronologically by dueDate.
 */
export function getDueOccurrences(
  schedules: ScheduledTransaction[],
  asOfDate: string,
  ledgerId?: string,
  maxPerSchedule = 24
): DueOccurrence[] {
  const occurrences: DueOccurrence[] = [];
  for (const schedule of schedules) {
    if (!schedule.enabled) continue;
    if (ledgerId && schedule.ledgerId && schedule.ledgerId !== ledgerId) continue;
    if (!ISO_DATE_RE.test(schedule.nextDueDate.trim())) continue;

    let cursor = schedule.nextDueDate.trim();
    const end = schedule.endDate?.trim() || "";
    let count = 0;

    while (cursor <= asOfDate && count < maxPerSchedule) {
      if (end && cursor > end) break;
      occurrences.push({ schedule, dueDate: cursor });
      const next = advanceDate(cursor, schedule.frequency);
      if (next <= cursor) break;
      cursor = next;
      count++;
    }
  }

  occurrences.sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    return a.schedule.name.localeCompare(b.schedule.name);
  });
  return occurrences;
}

function advancePast(schedule: ScheduledTransaction, occurrenceDate: string): ScheduledTransaction {
  let nextDue = schedule.nextDueDate.trim();
  const guardLimit = 120;
  let steps = 0;
  while (nextDue <= occurrenceDate && steps < guardLimit) {
    const candidate = advanceDate(nextDue, schedule.frequency);
    if (candidate <= nextDue) break;
    nextDue = candidate;
    steps++;
  }
  const end = schedule.endDate?.trim() || "";
  const enabled = end && nextDue > end ? false : schedule.enabled;
  return {
    ...schedule,
    nextDueDate: nextDue,
    enabled,
  };
}

export function applyPostOccurrence(
  schedule: ScheduledTransaction,
  occurrenceDate: string
): ScheduledTransaction {
  const updated = advancePast(schedule, occurrenceDate);
  return {
    ...updated,
    lastPostedDate: occurrenceDate,
  };
}

export function applySkipOccurrence(
  schedule: ScheduledTransaction,
  occurrenceDate: string
): ScheduledTransaction {
  return advancePast(schedule, occurrenceDate);
}
