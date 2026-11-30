import { describe, expect, it } from "vitest";

import { accepted, checkVersion, refused, valueOrThrow } from "./rule";

describe("rule results", () => {
  it("carries either the value or the refusal", () => {
    expect(accepted(42)).toEqual({ ok: true, value: 42 });
    expect(refused("WRONG_STATUS")).toEqual({
      ok: false,
      refusal: "WRONG_STATUS",
    });
  });

  it("unwraps an accepted value and throws on a refusal", () => {
    expect(valueOrThrow(accepted("pronto"))).toBe("pronto");
    expect(() => valueOrThrow(refused("WRONG_STATUS"))).toThrow(
      "Rule refused: WRONG_STATUS",
    );
  });
});

describe("checkVersion (RN23)", () => {
  const order = { number: 1042, version: 3 };

  it("accepts the version the person was looking at", () => {
    expect(checkVersion(order, 3)).toEqual(accepted(order));
  });

  it.each([2, 4])("refuses version %i as a conflict", (expected) => {
    expect(checkVersion(order, expected)).toEqual(refused("VERSION_CONFLICT"));
  });
});
