import { describe, expect, it } from "vitest";

import { darkModules } from "./qrDrawing";
import { formatTimeLeft } from "./pixDeadline";

const NOW = Date.parse("2026-12-28T14:30:00Z");

describe("the time left to pay", () => {
  it.each([
    ["2026-12-28T14:45:00Z", "15:00"],
    ["2026-12-28T14:44:59.200Z", "15:00"],
    ["2026-12-28T11:30:09-03:00", "00:09"],
    ["2026-12-28T14:29:59Z", "00:00"],
  ])("until %s is %s", (until, text) => {
    expect(formatTimeLeft(until, NOW)).toBe(text);
  });
});

describe("the drawing of the code", () => {
  it("is the same for the same code, and another for another", () => {
    expect(darkModules("PIX-1")).toBe(darkModules("PIX-1"));
    expect(darkModules("PIX-1")).not.toBe(darkModules("PIX-2"));
  });

  it("has the three squares of a QR Code", () => {
    for (const corner of ["M0 0h", "M24 0h", "M0 24h", "M3 3h", "M21 3h"]) {
      expect(darkModules("PIX-1")).toContain(corner);
    }
  });
});
