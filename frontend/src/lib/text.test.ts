import { describe, expect, it } from "vitest";

import { normalizeText } from "./text";

describe("normalizeText", () => {
  it.each([
    ["Garrafa Térmica", "garrafa termica"],
    ["  AÇÃO  ", "acao"],
    ["Empório", "emporio"],
    ["Pão de Açúcar", "pao de acucar"],
  ])("turns %j into %j", (value, expected) => {
    expect(normalizeText(value)).toBe(expected);
  });
});
