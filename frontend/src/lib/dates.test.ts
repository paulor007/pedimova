import { describe, expect, it } from "vitest";

import {
  addMinutes,
  addSeconds,
  formatDateTime,
  isAtOrAfter,
  isCalendarDay,
  isValidInstant,
  normalizeInstant,
  secondsBetween,
  startOfDay,
  startOfNextDay,
  toInstant,
} from "./dates";

describe("formatDateTime", () => {
  it("shows date and time in the Brazilian format", () => {
    expect(formatDateTime("2026-10-19T14:26:00-03:00")).toBe(
      "19/10/2026, 14:26",
    );
  });

  it("converts a time in another zone to Brasília time", () => {
    expect(formatDateTime("2026-10-19T17:26:00Z")).toBe("19/10/2026, 14:26");
  });
});

describe("toInstant", () => {
  it("writes Brasília time, to the second", () => {
    expect(toInstant(Date.parse("2026-10-19T17:30:00.789Z"))).toBe(
      "2026-10-19T14:30:00-03:00",
    );
  });
});

describe("addMinutes", () => {
  it.each([
    ["2026-10-19T14:30:00-03:00", 15, "2026-10-19T14:45:00-03:00"],
    ["2026-10-19T23:50:00-03:00", 15, "2026-10-20T00:05:00-03:00"],
    ["2026-10-19T17:30:00Z", 10, "2026-10-19T14:40:00-03:00"],
    ["2026-10-19T14:30:00-03:00", -30, "2026-10-19T14:00:00-03:00"],
  ])("%s + %i minutes = %s", (instant, minutes, expected) => {
    expect(addMinutes(instant, minutes)).toBe(expected);
  });

  it.each([
    ["a date as the screen shows it", "19/10/2026 14:30"],
    ["an instant with no offset", "2026-10-19T14:30:00"],
    ["an impossible date", "2026-13-45T14:30:00-03:00"],
    ["30 February", "2026-02-30T10:00:00-03:00"],
    ["24 o'clock", "2026-10-19T24:00:00-03:00"],
    ["minute 60", "2026-10-19T23:60:00-03:00"],
  ])("refuses %s", (_, text) => {
    expect(() => addMinutes(text, 15)).toThrow(RangeError);
  });
});

describe("isValidInstant and normalizeInstant", () => {
  it("accepts real moments, 29 February of a leap year included", () => {
    expect(isValidInstant("2028-02-29T10:00:00-03:00")).toBe(true);
    expect(isValidInstant("2026-10-19T17:30:00.789Z")).toBe(true);
    expect(isValidInstant("2026-02-29T10:00:00-03:00")).toBe(false);
    expect(isValidInstant("2026-10-19T14:30:00")).toBe(false);
  });

  it("writes any instant in Brasília time", () => {
    expect(normalizeInstant("2026-10-19T17:30:00Z")).toBe(
      "2026-10-19T14:30:00-03:00",
    );
  });
});

describe("isAtOrAfter", () => {
  it("compares the moments, not the texts", () => {
    // The same moment written with two offsets.
    expect(
      isAtOrAfter("2026-10-19T17:30:00Z", "2026-10-19T14:30:00-03:00"),
    ).toBe(true);
    expect(
      isAtOrAfter("2026-10-19T14:29:59-03:00", "2026-10-19T14:30:00-03:00"),
    ).toBe(false);
    expect(
      isAtOrAfter("2026-10-19T14:31:00-03:00", "2026-10-19T14:30:00-03:00"),
    ).toBe(true);
  });
});

describe("addSeconds and secondsBetween", () => {
  it("move an instant and measure the distance back", () => {
    const from = "2026-10-19T14:30:00-03:00";
    const to = addSeconds(from, 3725);

    expect(to).toBe("2026-10-19T15:32:05-03:00");
    expect(secondsBetween(from, to)).toBe(3725);
    expect(secondsBetween(to, from)).toBe(-3725);
  });

  it("goes back with negative seconds and rounds parts of a second", () => {
    expect(addSeconds("2026-10-19T14:30:00-03:00", -90)).toBe(
      "2026-10-19T14:28:30-03:00",
    );
    expect(
      secondsBetween("2026-10-19T17:30:00.000Z", "2026-10-19T17:30:01.600Z"),
    ).toBe(2);
    expect(
      secondsBetween("2026-10-19T17:30:00.000Z", "2026-10-19T17:30:00.400Z"),
    ).toBe(0);
  });

  it("measures across offsets and days", () => {
    expect(
      secondsBetween("2026-10-19T14:30:00-03:00", "2026-10-20T17:30:00Z"),
    ).toBe(24 * 60 * 60);
  });
});

describe("a day of a date field", () => {
  it.each([
    ["2026-12-28", true],
    ["2028-02-29", true],
    ["2026-02-30", false],
    ["2026-13-01", false],
    ["0202-12-28", false],
    ["28/12/2026", false],
    ["2026-12-28T10:00:00Z", false],
    ["", false],
  ])("%s is one: %s", (text, expected) => {
    expect(isCalendarDay(text)).toBe(expected);
  });

  it("goes from midnight to midnight in Brasília", () => {
    expect(startOfDay("2026-12-31")).toBe("2026-12-31T00:00:00-03:00");
    expect(startOfNextDay("2026-12-31")).toBe("2027-01-01T00:00:00-03:00");
  });
});
