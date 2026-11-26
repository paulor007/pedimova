import { describe, expect, it } from "vitest";

import { readChoice, readChoices, readPage } from "./searchParams";

const COLORS = ["red", "blue"] as const;

describe("readPage", () => {
  it.each([
    ["", 1],
    ["pagina=3", 3],
    ["pagina=0", 1],
    ["pagina=-2", 1],
    ["pagina=2.5", 1],
    ["pagina=abc", 1],
  ])("reads %j as page %i", (search, expected) => {
    expect(readPage(new URLSearchParams(search))).toBe(expected);
  });
});

describe("readChoices", () => {
  it("keeps only allowed values, once each", () => {
    const params = new URLSearchParams("cor=red&cor=green&cor=red&cor=blue");

    expect(readChoices(params, "cor", COLORS)).toEqual(["red", "blue"]);
  });
});

describe("readChoice", () => {
  it("returns the value when allowed", () => {
    expect(
      readChoice(new URLSearchParams("cor=blue"), "cor", COLORS, "red"),
    ).toBe("blue");
  });

  it("falls back when the value is missing or unknown", () => {
    expect(readChoice(new URLSearchParams(""), "cor", COLORS, "red")).toBe(
      "red",
    );
    expect(
      readChoice(new URLSearchParams("cor=pink"), "cor", COLORS, "red"),
    ).toBe("red");
  });
});
