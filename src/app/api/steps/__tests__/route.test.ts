// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/db/settings.repo", () => ({ getSettings: vi.fn() }))
vi.mock("@/db/totals.repo", () => ({ getDailyTotalsRange: vi.fn() }))
vi.mock("@/lib/session", () => ({ getSession: vi.fn() }))
import { getSettings } from "@/db/settings.repo"
import { getDailyTotalsRange } from "@/db/totals.repo"
import { getSession } from "@/lib/session"
import { GET } from "../route"

function day(date: string, totalSteps: number) {
  return {
    date,
    treadmillSteps: 0,
    outdoorSteps: totalSteps,
    totalSteps,
    treadmillDistanceMi: 0,
    outdoorDistanceMi: 1.23,
    totalDistanceMi: 1.23,
    treadmillCalories: 0,
    outdoorCalories: 99,
    totalCalories: 99,
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  // 2026-12-12 05:00 UTC is still Dec 11 in Los Angeles.
  vi.setSystemTime(new Date("2026-12-12T05:00:00Z"))
  vi.mocked(getSettings).mockResolvedValue({
    timezone: "America/Los_Angeles",
    healthIngestSecret: "do-not-leak",
  } as unknown as Awaited<ReturnType<typeof getSettings>>)
  vi.mocked(getDailyTotalsRange).mockResolvedValue([
    day("2026-12-10", 8123),
    day("2026-12-11", 10450),
  ])
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

const req = (qs = "") => new Request(`http://localhost/api/steps${qs}`)

describe("GET /api/steps", () => {
  it("returns daily step totals ending today in the owner's timezone", async () => {
    const res = await GET(req("?days=2"))
    expect(res.status).toBe(200)
    expect(getDailyTotalsRange).toHaveBeenCalledWith({
      startDate: "2026-12-10",
      endDate: "2026-12-11",
      timezone: "America/Los_Angeles",
    })
    expect(await res.json()).toEqual({
      timezone: "America/Los_Angeles",
      days: [
        { date: "2026-12-10", steps: 8123 },
        { date: "2026-12-11", steps: 10450 },
      ],
    })
  })

  it("defaults to the last 7 days", async () => {
    await GET(req())
    expect(getDailyTotalsRange).toHaveBeenCalledWith(
      expect.objectContaining({ startDate: "2026-12-05", endDate: "2026-12-11" }),
    )
  })

  it("rejects a bad days param with 400 and reads nothing", async () => {
    const res = await GET(req("?days=abc"))
    expect(res.status).toBe(400)
    expect(getDailyTotalsRange).not.toHaveBeenCalled()
  })

  it("is public and exposes only date and steps", async () => {
    const res = await GET(req("?days=2"))
    expect(getSession).not.toHaveBeenCalled()
    expect(res.headers.get("cache-control")).toBe("no-store")
    const text = JSON.stringify(await res.json())
    expect(text).not.toContain("do-not-leak")
    expect(text).not.toContain("Calories")
  })
})
