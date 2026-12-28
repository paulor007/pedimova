import { describe, expect, it } from "vitest";

import {
  EMPTY_ADJUSTMENT,
  adjustmentErrorsFromApi,
  adjustmentOf,
  availableAfter,
  quantityInput,
  validateAdjustment,
  type AdjustmentFields,
} from "./adjustmentForm";

const filled = (changes: Partial<AdjustmentFields>): AdjustmentFields => ({
  ...EMPTY_ADJUSTMENT,
  quantity: "5",
  reason: "Compra de maio",
  ...changes,
});

const BALANCE = { available: 40 };

describe("the adjustment of the window", () => {
  it.each([
    [{ type: "ENTRY" }, { type: "ENTRY", direction: "IN" }, 45],
    [{ type: "LOSS" }, { type: "LOSS", direction: "OUT" }, 35],
    [
      { type: "COUNT_CORRECTION", counted: "MORE" },
      { type: "COUNT_CORRECTION", direction: "IN" },
      45,
    ],
    [
      { type: "COUNT_CORRECTION", counted: "FEWER" },
      { type: "COUNT_CORRECTION", direction: "OUT" },
      35,
    ],
    [{ type: "COUNT_CORRECTION", counted: "" }, null, null],
  ] as const)("%j is %j and leaves %s", (changes, adjustment, after) => {
    expect(adjustmentOf(filled(changes))).toEqual(adjustment);
    expect(availableAfter(filled(changes), BALANCE)).toBe(after);
  });

  // An answer of the count kept from another type does not change this one.
  it("ignores what the count found when it is not a count", () => {
    expect(adjustmentOf(filled({ type: "ENTRY", counted: "FEWER" }))).toEqual({
      type: "ENTRY",
      direction: "IN",
    });
  });

  it("takes only digits as a quantity", () => {
    expect(quantityInput("-1.5 un")).toBe("15");
    expect(quantityInput("123456789")).toBe("1234567");
  });
});

describe("the errors of the window", () => {
  it.each([
    [{}, {}],
    [{ quantity: "" }, { quantity: "Informe a quantidade." }],
    [{ quantity: "0" }, { quantity: "Use um número inteiro, de 1 para cima." }],
    [{ quantity: "1000000" }, {}],
    [
      { quantity: "1000001" },
      { quantity: "Use no máximo 1.000.000 unidades por ajuste." },
    ],
    [{ type: "LOSS", quantity: "40" }, {}],
    [
      { type: "LOSS", quantity: "41" },
      { quantity: "Só há 40 unidades disponíveis." },
    ],
    [
      { type: "COUNT_CORRECTION" },
      { counted: "Diga o que a contagem encontrou." },
    ],
    [{ reason: "   " }, { reason: "Informe o motivo do ajuste." }],
    [{ reason: "a".repeat(200) }, {}],
    [{ reason: "a".repeat(201) }, { reason: "Use no máximo 200 caracteres." }],
  ] as const)("%j gives %j", (changes, errors) => {
    expect(validateAdjustment(filled(changes), BALANCE)).toEqual(errors);
  });

  it("say when there is nothing, or one unit, to take out", () => {
    const loss = filled({ type: "LOSS", quantity: "2" });

    expect(validateAdjustment(loss, { available: 0 }).quantity).toBe(
      "Não há unidades disponíveis para retirar.",
    );
    expect(validateAdjustment(loss, { available: 1 }).quantity).toBe(
      "Só há 1 unidade disponível.",
    );
  });

  it("place those of the API in the fields the window has", () => {
    expect(
      adjustmentErrorsFromApi([
        { field: "quantity", rule: "Type" },
        { field: "direction", rule: "ValidDirection" },
        { field: "productId", rule: "NotNull" },
      ]),
    ).toEqual({
      errors: {
        quantity: "Use um número inteiro, de 1 para cima.",
        counted: "Confira este campo.",
      },
      unplaced: true,
    });
  });
});
