/**
 * Age from a date of birth (US-03a). Pure: dates are "YYYY-MM-DD" strings, so there is no time
 * zone math here. Callers pass today's date in the shop's time zone (todayInManila).
 *
 * Someone born on Feb 29 turns a year older on Mar 1 in non-leap years.
 */
export const MIN_AGE = 18;
export const MAX_AGE = 120;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Year, month, day of a real calendar date, or null ("2026-02-30" is not a date). */
export function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** Whole years between birthDate and today. Negative if birthDate is after today. */
export function ageOn(birthDate: string, today: string): number {
  const birth = parseIsoDate(birthDate);
  const now = parseIsoDate(today);
  if (!birth || !now) throw new Error("ageOn: dates must be YYYY-MM-DD");
  const hadBirthday = now.month > birth.month || (now.month === birth.month && now.day >= birth.day);
  return now.year - birth.year - (hadBirthday ? 0 : 1);
}

/** Today's date in the Philippines as "YYYY-MM-DD". */
export function todayInManila(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now);
}
