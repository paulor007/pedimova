import { describe, expect, it } from "vitest";

import type { Product } from "../../../domain/product";
import type { ProductId } from "../../../domain/ids";
import {
  EMPTY_PRODUCT,
  differentFields,
  draftOf,
  fieldsOf,
  minimumStockInput,
  productErrorsFromApi,
  readableValue,
  skuInput,
  validateProduct,
  type ProductFields,
} from "./productForm";

const FILLED: ProductFields = {
  sku: "ESC-010",
  name: "Caneta esferográfica azul",
  description: "",
  category: "OFFICE",
  priceCents: 350,
  minimumStock: "40",
};

describe("the checks of the product form", () => {
  it("finds nothing in a product filled as the API takes it", () => {
    expect(validateProduct(FILLED)).toEqual({});
  });

  it("asks for each required field, in Portuguese", () => {
    expect(validateProduct({ ...EMPTY_PRODUCT, minimumStock: "" })).toEqual({
      sku: "Informe o SKU.",
      name: "Informe o nome do produto.",
      category: "Escolha a categoria.",
      minimumStock: "Informe o estoque mínimo.",
    });
  });

  it("takes a blank name as missing, as the API does", () => {
    expect(validateProduct({ ...FILLED, name: "   " }).name).toBe(
      "Informe o nome do produto.",
    );
  });

  it.each(["ESC 010", "ESC--010", "-ESC", "ESC-", "esc-010", "ÇA-1"])(
    "refuses the SKU %s, out of the pattern of the API",
    (sku) => {
      expect(validateProduct({ ...FILLED, sku }).sku).toBe(
        "Use letras maiúsculas e números, com hífen entre as partes, como ESC-010.",
      );
    },
  );

  it.each(["A", "ESC-010", "A1-B2-C3", "X".repeat(32)])(
    "accepts the SKU %s",
    (sku) => {
      expect(validateProduct({ ...FILLED, sku }).sku).toBeUndefined();
    },
  );

  it("stops at the limits of the API, and says the limit", () => {
    const errors = validateProduct({
      ...FILLED,
      sku: "X".repeat(33),
      name: "n".repeat(121),
      description: "d".repeat(2001),
    });

    expect(errors).toEqual({
      sku: "Use no máximo 32 caracteres.",
      name: "Use no máximo 120 caracteres.",
      description: "Use no máximo 2000 caracteres.",
    });
    expect(
      validateProduct({
        ...FILLED,
        name: "n".repeat(120),
        description: "d".repeat(2000),
      }),
    ).toEqual({});
  });

  it("takes a minimum stock up to the largest whole number the API keeps", () => {
    expect(validateProduct({ ...FILLED, minimumStock: "2147483647" })).toEqual(
      {},
    );
    expect(
      validateProduct({ ...FILLED, minimumStock: "2147483648" }).minimumStock,
    ).toBe("Use um número inteiro, zero ou maior.");
  });

  it("accepts a price of zero and refuses one below it", () => {
    expect(validateProduct({ ...FILLED, priceCents: 0 })).toEqual({});
    expect(validateProduct({ ...FILLED, priceCents: -1 }).priceCents).toBe(
      "Informe o preço em reais, como R$ 25,90.",
    );
  });
});

describe("what the product form sends", () => {
  it("sends trimmed texts and a number of minimum stock", () => {
    expect(
      draftOf({
        ...FILLED,
        sku: " ESC-010 ",
        name: " Caneta ",
        description: "  Tinta azul. ",
        minimumStock: "007",
      }),
    ).toEqual({
      sku: "ESC-010",
      name: "Caneta",
      description: "Tinta azul.",
      category: "OFFICE",
      priceCents: 350,
      minimumStock: 7,
    });
  });

  it("refuses to send a product without a category", () => {
    expect(() => draftOf({ ...FILLED, category: "" })).toThrow();
  });

  it("keeps only digits in the minimum stock, and writes the SKU in capitals", () => {
    expect(minimumStockInput("1.2a3-")).toBe("123");
    expect(minimumStockInput("12345678901234")).toBe("1234567890");
    expect(skuInput("esc-010")).toBe("ESC-010");
  });
});

describe("the errors the API gives to the product form", () => {
  it("places each error at its field, with the message of the rule", () => {
    expect(
      productErrorsFromApi([
        { field: "sku", rule: "Unique" },
        { field: "name", rule: "Size" },
        { field: "category", rule: "Enum" },
        { field: "priceCents", rule: "Type" },
        { field: "minimumStock", rule: "PositiveOrZero" },
      ]),
    ).toEqual({
      errors: {
        sku: "Já existe um produto com este SKU.",
        name: "Use no máximo 120 caracteres.",
        category: "Escolha uma das categorias da lista.",
        priceCents: "Informe o preço em reais, como R$ 25,90.",
        minimumStock: "Use zero ou um número maior.",
      },
      unplaced: false,
    });
  });

  it("reports a field the form does not have, instead of losing it", () => {
    expect(productErrorsFromApi([{ field: "stock", rule: "NotNull" }])).toEqual(
      { errors: {}, unplaced: true },
    );
  });
});

describe("the fields of a product saved", () => {
  const product: Product = {
    id: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0001" as ProductId,
    ...draftOf(FILLED),
    active: true,
    inUse: false,
    createdAt: "2026-11-02T13:00:00Z",
    updatedAt: "2026-11-02T13:00:00Z",
    version: 2,
  };

  it("fill the form as it was saved", () => {
    expect(fieldsOf(product)).toEqual(FILLED);
  });

  it("differ only where the API would keep another value", () => {
    expect(
      differentFields(FILLED, {
        ...FILLED,
        name: " Caneta esferográfica azul ",
      }),
    ).toEqual([]);
    expect(
      differentFields(FILLED, {
        ...FILLED,
        priceCents: 360,
        category: "KITCHEN",
      }),
    ).toEqual(["category", "priceCents"]);
  });

  it("read as the person sees them", () => {
    expect(readableValue("category", FILLED)).toBe("Escritório");
    expect(readableValue("priceCents", FILLED)).toBe("R$ 3,50");
    expect(readableValue("description", FILLED)).toBe("(vazia)");
    expect(readableValue("minimumStock", FILLED)).toBe("40");
  });
});
