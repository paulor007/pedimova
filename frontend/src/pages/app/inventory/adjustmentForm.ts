import type { StockAdjustment } from "../../../domain/inventory";
import { formatCount } from "../../../lib/count";
import { onlyDigits } from "../../../lib/masks";
import {
  ADJUSTMENT_FIELD_RULES,
  type StockRow,
} from "../../../services/inventoryService";
import type { FieldProblem } from "../../../services/serviceCall";
import {
  errorsFromApi,
  tooLong,
  type FieldMessages,
} from "../records/fieldMessages";

/** The fields of the window that adjusts the stock, as they are filled in. */
export type AdjustmentFields = {
  type: StockAdjustment["type"];
  /** Only for a count correction: what the count found */
  counted: "MORE" | "FEWER" | "";
  /** Text, so that the field can be empty while being filled */
  quantity: string;
  reason: string;
};

export type AdjustmentField = keyof AdjustmentFields;

export type AdjustmentErrors = Partial<Record<AdjustmentField, string>>;

/** In the order of the window, so that the first error gets the focus. */
export const ADJUSTMENT_FIELDS: readonly AdjustmentField[] = [
  "type",
  "counted",
  "quantity",
  "reason",
];

export const EMPTY_ADJUSTMENT: AdjustmentFields = {
  type: "ENTRY",
  counted: "",
  quantity: "",
  reason: "",
};

const RULES = ADJUSTMENT_FIELD_RULES;
const MOST = RULES.quantity.maximum;

const MESSAGES: Record<AdjustmentField, FieldMessages> = {
  type: { required: "Escolha o tipo de ajuste." },
  counted: { required: "Diga o que a contagem encontrou." },
  quantity: {
    required: "Informe a quantidade.",
    format: "Use um número inteiro, de 1 para cima.",
  },
  reason: {
    required: "Informe o motivo do ajuste.",
    tooLong: tooLong(RULES.reason.maxLength),
  },
};

/** Digits of the quantity: a whole number, never negative. */
export function quantityInput(typed: string): string {
  return onlyDigits(typed).slice(0, String(MOST).length);
}

/** The adjustment chosen, or null while the count did not say which way. */
export function adjustmentOf(fields: AdjustmentFields): StockAdjustment | null {
  switch (fields.type) {
    case "ENTRY":
      return { type: "ENTRY", direction: "IN" };
    case "LOSS":
      return { type: "LOSS", direction: "OUT" };
    case "COUNT_CORRECTION":
      return fields.counted === ""
        ? null
        : {
            type: "COUNT_CORRECTION",
            direction: fields.counted === "MORE" ? "IN" : "OUT",
          };
  }
}

/** What would be available after the adjustment, once the fields say it. */
export function availableAfter(
  fields: AdjustmentFields,
  balance: Pick<StockRow, "available">,
): number | null {
  const adjustment = adjustmentOf(fields);
  if (adjustment === null || fields.quantity === "") {
    return null;
  }
  const quantity = Number(fields.quantity);
  return (
    balance.available + (adjustment.direction === "IN" ? quantity : -quantity)
  );
}

/**
 * The errors the window can see before sending: the limits of the contract,
 * and the balance it shows (RN06, RN09). The API checks them again over the
 * balance of that moment, and decides.
 */
export function validateAdjustment(
  fields: AdjustmentFields,
  balance: Pick<StockRow, "available">,
): AdjustmentErrors {
  const errors: AdjustmentErrors = {};

  if (adjustmentOf(fields) === null) {
    errors.counted = MESSAGES.counted.required;
  }

  const quantity = Number(fields.quantity);
  const after = availableAfter(fields, balance);
  if (fields.quantity === "") {
    errors.quantity = MESSAGES.quantity.required;
  } else if (quantity < RULES.quantity.minimum) {
    errors.quantity = MESSAGES.quantity.format;
  } else if (quantity > MOST) {
    errors.quantity = `Use no máximo ${MOST.toLocaleString("pt-BR")} unidades por ajuste.`;
  } else if (after !== null && after < 0) {
    errors.quantity =
      balance.available === 0
        ? "Não há unidades disponíveis para retirar."
        : `Só há ${formatCount(balance.available, "unidade disponível", "unidades disponíveis")}.`;
  }

  const reason = fields.reason.trim();
  if (reason === "") {
    errors.reason = MESSAGES.reason.required;
  } else if (reason.length > RULES.reason.maxLength) {
    errors.reason = MESSAGES.reason.tooLong;
  }

  return errors;
}

/** The errors the API gave, in the fields of the window. */
export function adjustmentErrorsFromApi(problems: readonly FieldProblem[]) {
  return errorsFromApi<AdjustmentField>(problems, (field) => {
    switch (field) {
      case "type":
      case "quantity":
      case "reason":
        return [field, MESSAGES[field]];
      case "direction":
        return ["counted", MESSAGES.counted];
      default:
        return null;
    }
  });
}
