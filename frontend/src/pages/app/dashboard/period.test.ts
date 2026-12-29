import { describe, expect, it } from "vitest";

import { firstDay } from "./period";

describe("the first day of a period", () => {
  it.each([
    ["hoje", "2026-12-28"],
    ["7dias", "2026-12-22"],
    ["30dias", "2026-11-29"],
  ] as const)("of %s is %s, counting today", (period, day) => {
    expect(firstDay(period, Date.parse("2026-12-28T14:30:00Z"))).toBe(day);
  });

  // 01:00 of the 29th in UTC is still 22:00 of the 28th in Brasília.
  it("is the day in Brasília, whatever the clock of the computer", () => {
    expect(firstDay("hoje", Date.parse("2026-12-29T01:00:00Z"))).toBe(
      "2026-12-28",
    );
    expect(firstDay("hoje", Date.parse("2026-12-29T03:00:00Z"))).toBe(
      "2026-12-29",
    );
  });
});
