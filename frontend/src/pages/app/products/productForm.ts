import { onlyDigits } from "../../../lib/masks";
import { formatCents } from "../../../lib/money";
import {
  PRODUCT_CATEGORY,
  type Product,
  type ProductCategory,
} from "../../../domain/product";
import {
  PRODUCT_FIELD_RULES,
  type ProductDraft,
} from "../../../services/productService";
import type { FieldProblem } from "../../../services/serviceCall";
import {
  errorsFromApi,
  tooLong,
  type FieldMessages,
} from "../records/fieldMessages";

/** The fields of T10 as the person fills them. */
export type ProductFields = {
  sku: string;
  name: string;
  description: string;
  category: ProductCategory | "";
  priceCents: number;
  /** Text, so that the field can be empty while being filled */
  minimumStock: string;
};

export type ProductField = keyof ProductFields;

export type ProductErrors = Partial<Record<ProductField, string>>;

/** In the order of the form, so that the first error gets the focus. */
export const PRODUCT_FIELDS: readonly ProductField[] = [
  "sku",
  "name",
  "description",
  "category",
  "priceCents",
  "minimumStock",
];

export const PRODUCT_FIELD_LABEL: Record<ProductField, string> = {
  sku: "SKU",
  name: "Nome",
  description: "Descrição",
  category: "Categoria",
  priceCents: "Preço",
  minimumStock: "Estoque mínimo",
};

export const EMPTY_PRODUCT: ProductFields = {
  sku: "",
  name: "",
  description: "",
  category: "",
  priceCents: 0,
  minimumStock: "0",
};

const RULES = PRODUCT_FIELD_RULES;

/** The largest whole number the API keeps for the minimum stock. */
const MAX_MINIMUM_STOCK = 2_147_483_647;

/** Digits of the minimum stock: a whole number, never negative. */
export function minimumStockInput(typed: string): string {
  return onlyDigits(typed).slice(0, 10);
}

/** A SKU is written in capitals; the person may type it in any case. */
export function skuInput(typed: string): string {
  return typed.toUpperCase();
}

const MESSAGES: Record<ProductField, FieldMessages> = {
  sku: {
    required: "Informe o SKU.",
    format:
      "Use letras maiúsculas e números, com hífen entre as partes, como ESC-010.",
    tooLong: tooLong(RULES.sku.maxLength),
    taken: "Já existe um produto com este SKU.",
  },
  name: {
    required: "Informe o nome do produto.",
    tooLong: tooLong(RULES.name.maxLength),
  },
  description: {
    required: "Informe a descrição do produto.",
    tooLong: tooLong(RULES.description.maxLength),
  },
  category: {
    required: "Escolha a categoria.",
    format: "Escolha uma das categorias da lista.",
  },
  priceCents: {
    required: "Informe o preço.",
    format: "Informe o preço em reais, como R$ 25,90.",
  },
  minimumStock: {
    required: "Informe o estoque mínimo.",
    format: "Use um número inteiro, zero ou maior.",
  },
};

/** The fields of a product already saved. */
export function fieldsOf(product: Product): ProductFields {
  return {
    sku: product.sku,
    name: product.name,
    description: product.description,
    category: product.category,
    priceCents: product.priceCents,
    minimumStock: String(product.minimumStock),
  };
}

/**
 * The errors the form can see before sending: the same limits the API
 * checks, read from its contract. The API checks them again, and decides
 * what only it knows, such as a SKU already taken.
 */
export function validateProduct(fields: ProductFields): ProductErrors {
  const errors: ProductErrors = {};
  const sku = fields.sku.trim();

  if (sku === "") {
    errors.sku = MESSAGES.sku.required;
  } else if (sku.length > RULES.sku.maxLength) {
    errors.sku = MESSAGES.sku.tooLong;
  } else if (!new RegExp(RULES.sku.pattern).test(sku)) {
    errors.sku = MESSAGES.sku.format;
  }

  const name = fields.name.trim();
  if (name === "") {
    errors.name = MESSAGES.name.required;
  } else if (name.length > RULES.name.maxLength) {
    errors.name = MESSAGES.name.tooLong;
  }

  if (fields.description.trim().length > RULES.description.maxLength) {
    errors.description = MESSAGES.description.tooLong;
  }

  if (fields.category === "") {
    errors.category = MESSAGES.category.required;
  }

  if (fields.priceCents < RULES.priceCents.minimum) {
    errors.priceCents = MESSAGES.priceCents.format;
  }

  if (fields.minimumStock === "") {
    errors.minimumStock = MESSAGES.minimumStock.required;
  } else if (
    !/^\d+$/.test(fields.minimumStock) ||
    Number(fields.minimumStock) > MAX_MINIMUM_STOCK
  ) {
    errors.minimumStock = MESSAGES.minimumStock.format;
  }

  return errors;
}

/** What goes to the API, from fields without errors. */
export function draftOf(fields: ProductFields): ProductDraft {
  if (fields.category === "") {
    throw new Error("A product needs a category before it is sent");
  }
  return {
    sku: fields.sku.trim(),
    name: fields.name.trim(),
    description: fields.description.trim(),
    category: fields.category,
    priceCents: fields.priceCents,
    minimumStock: Number(fields.minimumStock),
  };
}

/** The fields the API refused, with the message of each one. */
export function productErrorsFromApi(problems: readonly FieldProblem[]) {
  return errorsFromApi<ProductField>(problems, (field) =>
    field in MESSAGES
      ? [field as ProductField, MESSAGES[field as ProductField]]
      : null,
  );
}

/** How a field reads, to tell its current value in a version conflict. */
export function readableValue(field: ProductField, fields: ProductFields) {
  switch (field) {
    case "category":
      return fields.category === ""
        ? "—"
        : PRODUCT_CATEGORY[fields.category].label;
    case "priceCents":
      return formatCents(fields.priceCents);
    case "description":
      return fields.description.trim() === "" ? "(vazia)" : fields.description;
    default:
      return fields[field] === "" ? "—" : String(fields[field]);
  }
}

/** The fields whose values differ, as the API would keep them. */
export function differentFields(
  one: ProductFields,
  other: ProductFields,
): ProductField[] {
  return PRODUCT_FIELDS.filter(
    (field) =>
      readableValue(field, one).trim() !== readableValue(field, other).trim(),
  );
}
