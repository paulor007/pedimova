import { expect, it } from "vitest";

import { seededRandom } from "../../../lib/random";
import { validateCustomer } from "./customerForm";
import { fictitiousCustomer } from "./fictitiousCustomer";

it.each(["PERSON", "COMPANY"] as const)(
  "invents a %s that the form accepts, and never the same one",
  (kind) => {
    const { next } = seededRandom(39);
    const invented = Array.from({ length: 300 }, () =>
      fictitiousCustomer(kind, next),
    );

    for (const customer of invented) {
      expect(validateCustomer(customer)).toEqual({});
      expect(customer.kind).toBe(kind);
      // Nobody receives what is sent to this domain.
      expect(customer.email).toMatch(/^[a-z.]+@exemplo\.com\.br$/);
    }
    // Two with the same document could not both be saved.
    expect(new Set(invented.map(({ document }) => document)).size).toBe(300);
  },
);
