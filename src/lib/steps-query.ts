import { addDays } from "@/lib/dates"

/** Days returned by GET /api/steps when no `days` param is given. */
export const DEFAULT_DAYS = 7
/** Upper bound for `days`: the dashboard's trailing year, plus a leap day. */
export const MAX_DAYS = 366

/**
 * Parse the `days` query param. Missing or empty means DEFAULT_DAYS; a whole
 * number from 1 to MAX_DAYS is accepted; anything else returns null (400).
 */
export function parseDaysParam(raw: string | null): number | null {
  if (raw === null || raw === "") return DEFAULT_DAYS
  if (!/^\d+$/.test(raw)) return null
  const n = Number(raw)
  return n >= 1 && n <= MAX_DAYS ? n : null
}

/** Inclusive date range of `days` calendar days ending on `today` (YYYY-MM-DD). */
export function stepsRange(
  today: string,
  days: number,
): { startDate: string; endDate: string } {
  return { startDate: addDays(today, -(days - 1)), endDate: today }
}
