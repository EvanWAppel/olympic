import { describe, expect, it } from "vitest"
import { DEFAULT_DAYS, MAX_DAYS, parseDaysParam, stepsRange } from "../steps-query"

describe("parseDaysParam", () => {
  it("defaults when the param is missing or empty", () => {
    expect(parseDaysParam(null)).toBe(DEFAULT_DAYS)
    expect(parseDaysParam("")).toBe(DEFAULT_DAYS)
  })

  it("accepts whole numbers from 1 to MAX_DAYS", () => {
    expect(parseDaysParam("1")).toBe(1)
    expect(parseDaysParam("30")).toBe(30)
    expect(parseDaysParam(String(MAX_DAYS))).toBe(MAX_DAYS)
  })

  it("rejects anything else", () => {
    for (const bad of ["0", "-3", "1.5", "abc", "7days", String(MAX_DAYS + 1)]) {
      expect(parseDaysParam(bad)).toBeNull()
    }
  })
})

describe("stepsRange", () => {
  it("ends today and covers `days` calendar days", () => {
    expect(stepsRange("2026-12-12", 1)).toEqual({ startDate: "2026-12-12", endDate: "2026-12-12" })
    expect(stepsRange("2026-12-12", 7)).toEqual({ startDate: "2026-12-06", endDate: "2026-12-12" })
  })

  it("crosses month and year boundaries", () => {
    expect(stepsRange("2026-01-02", 5)).toEqual({ startDate: "2025-12-29", endDate: "2026-01-02" })
  })
})
