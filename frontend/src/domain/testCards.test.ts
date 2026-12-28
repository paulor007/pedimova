import { describe, expect, it } from "vitest";

import provider from "../../../backend/payment-provider/src/main/java/br/com/pedimova/provider/TestCard.java?raw";
import { isTestCard, TEST_CARDS } from "./testCards";

describe("the test cards", () => {
  // The screen lists them, and the provider decides: a card in only one of
  // the two lists would be offered and then refused.
  it("are the ones the provider knows, with the same answers", () => {
    const known = [...provider.matchAll(/"(\d{16})", (null|Refusal\.\w+)/g)];

    expect(known.length).toBeGreaterThan(0);
    expect(
      TEST_CARDS.map(({ number, approved }) => [number, approved]),
    ).toEqual(known.map(([, number, refusal]) => [number, refusal === "null"]));
  });

  it("are known with or without spaces, and no other number is", () => {
    expect(isTestCard("4111 1111 1111 1111")).toBe(true);
    expect(isTestCard("4000000000000002")).toBe(true);
    expect(isTestCard("4111 1111 1111 1112")).toBe(false);
    expect(isTestCard("")).toBe(false);
  });
});
