import { NextResponse } from "next/server"
import { getSettings } from "@/db/settings.repo"
import { getDailyTotalsRange } from "@/db/totals.repo"
import { localDateKey } from "@/lib/dates"
import { parseDaysParam, stepsRange } from "@/lib/steps-query"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Public, read-only: daily step totals for the last `days` days (default 7),
 * ending today in the owner's timezone. Same deduplicated numbers the public
 * dashboard already charts, so it exposes nothing new. Lets other tools (the
 * todo-dashboard points scheme) read steps without a session or a secret.
 *
 *   GET /api/steps?days=2 → { timezone, days: [{ date, steps }, …] }
 */
export async function GET(req: Request) {
  const days = parseDaysParam(new URL(req.url).searchParams.get("days"))
  if (days === null) {
    return NextResponse.json(
      { error: "invalid_input", message: "days must be a whole number from 1 to 366" },
      { status: 400 },
    )
  }

  const { timezone } = await getSettings()
  const today = localDateKey(new Date(), timezone)
  const totals = await getDailyTotalsRange({ ...stepsRange(today, days), timezone })

  return NextResponse.json(
    { timezone, days: totals.map((t) => ({ date: t.date, steps: t.totalSteps })) },
    { headers: { "Cache-Control": "no-store" } },
  )
}
