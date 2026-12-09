import { describe, expect, it } from "vitest";
import {
  formatAge,
  formatEta,
  formatInr,
  formatItems,
  formatPercentagePoints,
  formatPercent,
  formatSimClock,
} from "./format";

describe("number and metric formatting", () => {
  it("formats paise as scoped INR without a locale decimal tail", () => {
    expect(formatInr(6_000_000)).toBe("₹60,000");
    expect(formatInr(100_000)).toBe("₹1,000");
    expect(formatInr(null)).toBe("—");
  });

  it("rounds displayed percentages to at most one decimal", () => {
    expect(formatPercent(99.94)).toBe("99.9%");
    expect(formatPercent(12)).toBe("12%");
    expect(formatPercent(null)).toBe("—");
    expect(formatPercentagePoints(-25.5)).toBe("-25.5 pp");
  });

  it("renders missing or invalid ETA as Infeasible", () => {
    expect(formatEta(null)).toBe("Infeasible");
    expect(formatEta(undefined)).toBe("Infeasible");
    expect(formatEta(20_000)).toBe("20 s");
    expect(formatEta(20_500)).toBe("20.5 s");
  });

  it("keeps each SKU quantity in its own unit without a redundant word", () => {
    expect(
      formatItems({ drinking_water: 100, medical_kits: 60 }),
    ).toBe("100 L drinking water · 60 medical kits");
    expect(formatItems({ food_kits: 20 })).toBe("20 food kits");
    expect(formatItems({ blankets: 10 })).toBe("10 blankets");
    expect(formatItems(null)).toBe("—");
  });

  it("formats the simulation clock in minutes and seconds", () => {
    expect(formatSimClock(0)).toBe("00:00");
    expect(formatSimClock(10_000)).toBe("00:10");
    expect(formatSimClock(3_725_000)).toBe("01:02:05");
    expect(formatSimClock(null)).toBe("--:--");
  });

  it("describes sample age from an explicit now", () => {
    const now = Date.parse("2026-12-09T10:00:00Z");
    expect(formatAge("2026-12-09T09:59:30Z", now)).toBe("30 s ago");
    expect(formatAge("2026-12-09T09:55:00Z", now)).toBe("5 min ago");
    expect(formatAge(null, now)).toBe("age unknown");
  });
});
