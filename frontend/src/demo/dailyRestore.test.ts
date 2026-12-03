import { describe, expect, it } from "vitest";

import { isRestoreDue, lastDailyRestore } from "./dailyRestore";

describe("lastDailyRestore (RN31)", () => {
  it.each([
    ["2026-10-19T02:59:59-03:00", "2026-10-18T03:00:00-03:00"],
    ["2026-10-19T03:00:00-03:00", "2026-10-19T03:00:00-03:00"],
    ["2026-10-19T23:59:59-03:00", "2026-10-19T03:00:00-03:00"],
    // Early on the first day of a month, the restore was on the last day of the other.
    ["2026-11-01T01:00:00-03:00", "2026-10-31T03:00:00-03:00"],
    // 05:59 in UTC is 02:59 in Brasília: still before today's restore.
    ["2026-10-19T05:59:59Z", "2026-10-18T03:00:00-03:00"],
    // 22:30 in California is 03:30 of the next day in Brasília.
    ["2026-10-19T22:30:00-08:00", "2026-10-20T03:00:00-03:00"],
  ])("at %s it was %s", (now, expected) => {
    expect(lastDailyRestore(now)).toBe(expected);
  });
});

describe("isRestoreDue (RN31)", () => {
  const restoredAt = "2026-10-18T10:00:00-03:00";

  it("waits for the next 3h", () => {
    expect(isRestoreDue(restoredAt, "2026-10-18T23:00:00-03:00")).toBe(false);
    expect(isRestoreDue(restoredAt, "2026-10-19T02:59:59-03:00")).toBe(false);
  });

  it("is due from 3h on, however long the browser stayed closed", () => {
    expect(isRestoreDue(restoredAt, "2026-10-19T03:00:00-03:00")).toBe(true);
    expect(isRestoreDue(restoredAt, "2026-11-30T15:00:00-03:00")).toBe(true);
  });

  it("is not due again for data restored at 3h itself", () => {
    const atThree = "2026-10-19T03:00:00-03:00";
    expect(isRestoreDue(atThree, "2026-10-19T18:00:00-03:00")).toBe(false);
  });
});
