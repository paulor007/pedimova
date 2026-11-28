import { describe, expect, expectTypeOf, it } from "vitest";

import { parseId, type CustomerId, type ProductId } from "./ids";

const UUID = "3c91e0a4-7b2d-4c5f-9a1e-0d8b6f2c4e71";

describe("parseId", () => {
  it("accepts a UUID and keeps the canonical lowercase form", () => {
    expect(parseId<"Customer">(UUID)).toBe(UUID);
    expect(parseId<"Customer">(UUID.toUpperCase())).toBe(UUID);
  });

  it.each(["", "1042", "pay_3c91e0", `{${UUID}}`, UUID.slice(1), ` ${UUID}`])(
    "refuses %j",
    (value) => {
      expect(parseId<"Customer">(value)).toBeNull();
    },
  );

  it("keeps ids of different entities apart (RN05)", () => {
    const customerId = parseId<"Customer">(UUID);
    expectTypeOf(customerId).toEqualTypeOf<CustomerId | null>();

    // @ts-expect-error -- a customer id never passes for a product id
    const productId: ProductId | null = customerId;

    // The difference exists only for the compiler: the text is the same.
    expect(productId).toBe(UUID);
  });
});
