import { describe, expect, it } from "vitest";

import { formatDateTime } from "./dates";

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
