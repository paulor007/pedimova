import { describe, expect, it } from "vitest";

import { formatCount } from "./count";

describe("formatCount", () => {
  it.each([
    [0, "0 produtos"],
    [1, "1 produto"],
    [2, "2 produtos"],
    [1200, "1.200 produtos"],
  ])("formats %i as %j", (count, expected) => {
    expect(formatCount(count, "produto", "produtos")).toBe(expected);
  });
});
