import { onlyDigits } from "../../../lib/masks";
import { ORDER_ITEM_RULES, ORDER_RULES } from "../../../services/orderService";
import type { ProductSummary } from "../../../services/productService";
import type { FieldProblem } from "../../../services/serviceCall";

/** A product of the order being filled in, with the quantity as typed. */
export type OrderLine = Readonly<{
  product: ProductSummary;
  quantity: string;
}>;

/** What is wrong in the form, each one next to where it is fixed. */
export type OrderErrors = Readonly<{
  customer?: string;
  items?: string;
  /** By the id of the product */
  quantities: Readonly<Record<string, string>>;
}>;

export const NO_ERRORS: OrderErrors = { quantities: {} };

const { minimum: MIN_UNITS, maximum: MAX_UNITS } = ORDER_ITEM_RULES.quantity;
export const MAX_LINES = ORDER_RULES.items.maxItems;

const CUSTOMER_GONE =
  "Este cliente não pode mais receber pedidos. Escolha outro.";
const PRODUCT_GONE = "Este produto não pode mais ser vendido. Remova o item.";

/** Only the digits, as many as the largest quantity the API takes. */
export function unitsInput(text: string): string {
  return onlyDigits(text).slice(0, String(MAX_UNITS).length);
}

/** The units typed, or null while they are not a quantity of an order. */
export function unitsOf(line: OrderLine): number | null {
  const units = Number(line.quantity);
  return line.quantity !== "" && units >= MIN_UNITS && units <= MAX_UNITS
    ? units
    : null;
}

export function lineCents(line: OrderLine): number {
  return (unitsOf(line) ?? 0) * line.product.priceCents;
}

export function totalCents(lines: readonly OrderLine[]): number {
  return lines.reduce((total, line) => total + lineCents(line), 0);
}

/** Puts the product in the order, or one more unit of it if already there. */
export function withProduct(
  lines: readonly OrderLine[],
  product: ProductSummary,
): OrderLine[] {
  const there = lines.some((line) => line.product.id === product.id);
  return there
    ? lines.map((line) =>
        line.product.id === product.id
          ? {
              // The price and the name just found are the current ones.
              product,
              quantity: unitsInput(String((unitsOf(line) ?? 0) + 1)),
            }
          : line,
      )
    : [...lines, { product, quantity: "1" }];
}

/** What is missing, as the API would say it (RN01). */
export function validateOrder(
  customer: unknown,
  lines: readonly OrderLine[],
): OrderErrors {
  return {
    ...(customer === null && { customer: "Escolha o cliente do pedido." }),
    ...(lines.length === 0 && { items: "Inclua pelo menos um produto." }),
    quantities: Object.fromEntries(
      lines
        .filter((line) => unitsOf(line) === null)
        .map((line) => [
          line.product.id,
          line.quantity === "" || Number(line.quantity) < MIN_UNITS
            ? "Informe pelo menos 1 unidade."
            : "São até 1.000.000 de unidades.",
        ]),
    ),
  };
}

export function hasErrors(errors: OrderErrors): boolean {
  return (
    errors.customer !== undefined ||
    errors.items !== undefined ||
    Object.keys(errors.quantities).length > 0
  );
}

/** Places what the API refused in the form (RN01, RN02). */
export function orderErrorsFromApi(
  problems: readonly FieldProblem[],
  lines: readonly OrderLine[],
): OrderErrors {
  const quantities: Record<string, string> = {};
  let customer: string | undefined;
  for (const { field } of problems) {
    const [first, which, what] = field.split(".");
    if (first === "customerId") {
      customer = CUSTOMER_GONE;
    }
    // items.<id> for a product that is gone; items.<position>.quantity for
    // a quantity the API does not take.
    const line = lines.find(({ product }) => product.id === which);
    if (first === "items" && line) {
      quantities[line.product.id] = PRODUCT_GONE;
    }
    const at = what === "quantity" ? lines[Number(which)] : undefined;
    if (first === "items" && at) {
      quantities[at.product.id] = "Confira a quantidade.";
    }
  }
  return { ...(customer && { customer }), quantities };
}
