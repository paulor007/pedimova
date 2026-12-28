import { describe, expect, it } from "vitest";

import type { ProductSummary } from "../../../services/productService";
import { BOTTLE_ID, PAN_ID } from "./fakeOrders";
import {
  EMPTY_CARD,
  orderErrorsFromApi,
  totalCents,
  unitsInput,
  validateOrder,
  withProduct,
  type OrderLine,
  type PaymentChoice,
} from "./orderForm";

const BOTTLE: ProductSummary = {
  id: BOTTLE_ID,
  sku: "COZ-001",
  name: "Garrafa térmica 1 L",
  category: "KITCHEN",
  priceCents: 8990,
  active: true,
};
const PAN: ProductSummary = { ...BOTTLE, id: PAN_ID, priceCents: 15000 };
const line = (product: ProductSummary, quantity: string): OrderLine => ({
  product,
  quantity,
});

describe("the lines of an order", () => {
  it("add up quantity by price, and what is not a quantity is nothing", () => {
    expect(totalCents([line(BOTTLE, "3"), line(PAN, "1"), line(PAN, "")])).toBe(
      41970,
    );
  });

  it("have each product once, with the price found last", () => {
    const [found] = withProduct([line(BOTTLE, "2")], {
      ...BOTTLE,
      priceCents: 9990,
    });

    expect(found).toEqual({
      product: { ...BOTTLE, priceCents: 9990 },
      quantity: "3",
    });
    expect(withProduct([line(BOTTLE, "2")], PAN)).toHaveLength(2);
  });

  it("take only digits, up to the size of the largest quantity", () => {
    expect(unitsInput("-1,5 un")).toBe("15");
    expect(unitsInput("123456789")).toBe("1234567");
  });
});

const PIX: PaymentChoice = { method: "PIX", card: EMPTY_CARD };
const byCard = (
  number: string,
  expiry: string,
  holder = "ANA SOUZA",
): PaymentChoice => ({ method: "CARD", card: { number, expiry, holder } });

describe("the errors of a card", () => {
  const errorsOf = (payment: PaymentChoice) =>
    validateOrder({}, [line(BOTTLE, "1")], payment, new Date(2026, 11, 28))
      .card;

  it("are none for a test card that is in time", () => {
    expect(errorsOf(byCard("4111 1111 1111 1111", "12/26"))).toEqual({});
    expect(errorsOf(byCard("4000 0000 0000 9995", "01/30"))).toEqual({});
  });

  // A number that is not a test goes nowhere, so it is refused here.
  it("say what is wrong with each field", () => {
    const words = {
      number: expect.stringContaining("números de teste"),
      expiry: expect.stringContaining("ainda não passou"),
    };
    expect(errorsOf(byCard("4539 1488 0343 6467", "11/26"))).toEqual(words);
    expect(errorsOf(byCard("4111 1111", "13/30", " "))).toEqual({
      ...words,
      holder: expect.stringContaining("nome"),
    });
    expect(errorsOf(byCard("", "1/3"))).toEqual(words);
  });

  it("do not matter to who pays by PIX", () => {
    expect(errorsOf(PIX)).toEqual({});
  });
});

describe("the errors of an order", () => {
  it.each([
    ["", "Informe pelo menos 1 unidade."],
    ["0", "Informe pelo menos 1 unidade."],
    ["1000001", "São até 1.000.000 de unidades."],
    ["1000000", undefined],
  ])("of a quantity of %j", (quantity, message) => {
    expect(
      validateOrder({}, [line(BOTTLE, quantity)], PIX).quantities[BOTTLE_ID],
    ).toBe(message);
  });

  it("come from the API to the line, by the product or by the position", () => {
    const lines = [line(BOTTLE, "1"), line(PAN, "1")];

    expect(
      orderErrorsFromApi(
        [
          { field: `items.${BOTTLE_ID}`, rule: "Unavailable" },
          { field: "items.1.quantity", rule: "Max" },
          { field: "customerId", rule: "Unavailable" },
          { field: "expiry", rule: "Expiry" },
        ],
        lines,
      ),
    ).toEqual({
      customer: expect.stringContaining("Escolha outro"),
      quantities: {
        [BOTTLE_ID]: expect.stringContaining("Remova o item"),
        [PAN_ID]: "Confira a quantidade.",
      },
      card: { expiry: expect.stringContaining("ainda não passou") },
    });
  });
});
