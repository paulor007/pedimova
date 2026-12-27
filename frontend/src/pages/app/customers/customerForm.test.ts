import { describe, expect, it } from "vitest";

import type { Customer } from "../../../domain/customer";
import type { CustomerId } from "../../../domain/ids";
import {
  EMPTY_CUSTOMER,
  customerErrorsFromApi,
  customerFieldLabel,
  differentFields,
  documentInput,
  draftOf,
  fieldsOf,
  phoneInput,
  postalCodeInput,
  readableValue,
  validateCustomer,
  type CustomerFields,
} from "./customerForm";

/** Fictitious data: the CPF only has valid check digits. */
const PERSON: CustomerFields = {
  kind: "PERSON",
  name: "Ana Souza",
  document: "529.982.247-25",
  email: "ana.souza@exemplo.com.br",
  phone: "(31) 98765-4321",
  postalCode: "30140-071",
  street: "Rua dos Exemplos",
  number: "120",
  complement: "",
  district: "Centro",
  city: "Belo Horizonte",
  state: "MG",
};

const COMPANY: CustomerFields = {
  ...PERSON,
  kind: "COMPANY",
  name: "Papelaria Modelo Ltda",
  document: "11.444.777/0001-61",
};

describe("the document as it is typed", () => {
  it("takes the punctuation of a CPF, up to 11 digits", () => {
    expect(documentInput("PERSON", "52998224725999")).toBe("529.982.247-25");
    expect(documentInput("PERSON", "5299")).toBe("529.9");
    expect(documentInput("PERSON", "12ABC")).toBe("12");
  });

  it("takes the punctuation of a CNPJ, letters included, up to 14", () => {
    expect(documentInput("COMPANY", "11444777000161")).toBe(
      "11.444.777/0001-61",
    );
    expect(documentInput("COMPANY", "12abc34501de35")).toBe(
      "12.ABC.345/01DE-35",
    );
    expect(documentInput("COMPANY", "1144477700016199")).toBe(
      "11.444.777/0001-61",
    );
  });

  it("formats the phone and the CEP, with their limits", () => {
    expect(phoneInput("3133334444")).toBe("(31) 3333-4444");
    expect(phoneInput("319876543210")).toBe("(31) 98765-4321");
    expect(postalCodeInput("301400719")).toBe("30140-071");
  });
});

describe("the checks of the customer form", () => {
  it("find nothing in a person or a company filled as the API takes them", () => {
    expect(validateCustomer(PERSON)).toEqual({});
    expect(validateCustomer(COMPANY)).toEqual({});
    expect(
      validateCustomer({ ...COMPANY, document: "12.ABC.345/01DE-35" }),
    ).toEqual({});
  });

  it("ask for each required field, in Portuguese", () => {
    expect(validateCustomer(EMPTY_CUSTOMER)).toEqual({
      name: "Informe o nome.",
      document: "Informe o CPF.",
      email: "Informe o e-mail, que recebe os avisos dos pedidos.",
      phone: "Informe o telefone com DDD.",
      postalCode: "Informe o CEP.",
      street: "Informe a rua.",
      number: "Informe o número, ou S/N.",
      district: "Informe o bairro.",
      city: "Informe a cidade.",
      state: "Escolha a UF.",
    });
  });

  it("speak of the company name and the CNPJ for a company", () => {
    expect(
      validateCustomer({ ...EMPTY_CUSTOMER, kind: "COMPANY" }),
    ).toMatchObject({
      name: "Informe a razão social.",
      document: "Informe o CNPJ.",
    });
  });

  it.each([
    ["PERSON", "529.982.247-26", "CPF inválido. Confira os 11 dígitos."],
    ["PERSON", "111.111.111-11", "CPF inválido. Confira os 11 dígitos."],
    ["PERSON", "529.982.247", "CPF inválido. Confira os 11 dígitos."],
    // A CNPJ does not do for a person, nor a CPF for a company.
    ["PERSON", "11.444.777/0001-61", "CPF inválido. Confira os 11 dígitos."],
    ["COMPANY", "529.982.247-25", "CNPJ inválido. Confira os 14 caracteres."],
    [
      "COMPANY",
      "11.444.777/0001-62",
      "CNPJ inválido. Confira os 14 caracteres.",
    ],
    [
      "COMPANY",
      "12.ABC.345/01DE-3A",
      "CNPJ inválido. Confira os 14 caracteres.",
    ],
  ] as const)("refuse for %s the document %s", (kind, document, message) => {
    expect(validateCustomer({ ...PERSON, kind, document }).document).toBe(
      message,
    );
  });

  it.each(["ana", "ana@", "@exemplo.com", "ana souza@exemplo.com", "a@b@c"])(
    "refuse the e-mail %s, as the API does",
    (email) => {
      expect(validateCustomer({ ...PERSON, email }).email).toBe(
        "Use um e-mail como nome@empresa.com.br.",
      );
    },
  );

  it("refuse a phone without the DDD and a short CEP", () => {
    expect(validateCustomer({ ...PERSON, phone: "98765-4321" })).toEqual({
      phone: "Use o DDD e o número, com 10 ou 11 dígitos.",
    });
    expect(validateCustomer({ ...PERSON, postalCode: "30140-07" })).toEqual({
      postalCode: "Use os 8 dígitos do CEP.",
    });
  });

  it("stop at the limits of the API, and say the limit", () => {
    expect(
      validateCustomer({
        ...PERSON,
        name: "n".repeat(151),
        email: `${"e".repeat(250)}@x.br`,
        street: "r".repeat(121),
        number: "1".repeat(21),
        complement: "c".repeat(61),
        district: "b".repeat(81),
        city: "c".repeat(81),
      }),
    ).toEqual({
      name: "Use no máximo 150 caracteres.",
      email: "Use no máximo 254 caracteres.",
      street: "Use no máximo 120 caracteres.",
      number: "Use no máximo 20 caracteres.",
      complement: "Use no máximo 60 caracteres.",
      district: "Use no máximo 80 caracteres.",
      city: "Use no máximo 80 caracteres.",
    });
  });
});

describe("what the customer form sends", () => {
  it("sends the document, phone and CEP without punctuation, and texts trimmed", () => {
    expect(
      draftOf({
        ...COMPANY,
        document: "12.abc.345/01de-35",
        name: " Papelaria ",
      }),
    ).toEqual({
      kind: "COMPANY",
      name: "Papelaria",
      document: "12ABC34501DE35",
      email: "ana.souza@exemplo.com.br",
      phone: "31987654321",
      address: {
        postalCode: "30140071",
        street: "Rua dos Exemplos",
        number: "120",
        complement: null,
        district: "Centro",
        city: "Belo Horizonte",
        state: "MG",
      },
    });
  });

  it("sends a complement when there is one", () => {
    expect(
      draftOf({ ...PERSON, complement: " Sala 3 " }).address.complement,
    ).toBe("Sala 3");
  });
});

describe("the errors the API gives to the customer form", () => {
  it("places the errors of the address at their fields", () => {
    expect(
      customerErrorsFromApi(
        [
          { field: "document", rule: "Unique" },
          { field: "email", rule: "Email" },
          { field: "address.postalCode", rule: "Pattern" },
          { field: "address.state", rule: "Enum" },
        ],
        "PERSON",
      ),
    ).toEqual({
      errors: {
        document: "Já existe um cliente com este CPF.",
        email: "Use um e-mail como nome@empresa.com.br.",
        postalCode: "Use os 8 dígitos do CEP.",
        state: "Escolha uma UF da lista.",
      },
      unplaced: false,
    });
  });

  it("speaks of the CNPJ for a company", () => {
    expect(
      customerErrorsFromApi(
        [{ field: "document", rule: "ValidDocument" }],
        "COMPANY",
      ).errors,
    ).toEqual({ document: "CNPJ inválido. Confira os 14 caracteres." });
  });

  it("reports what it cannot place, such as a field out of its place", () => {
    expect(
      customerErrorsFromApi(
        [
          { field: "postalCode", rule: "Pattern" },
          { field: "address", rule: "NotNull" },
          { field: "address.name", rule: "Size" },
        ],
        "PERSON",
      ),
    ).toEqual({ errors: {}, unplaced: true });
  });
});

describe("the fields of a customer saved", () => {
  const customer: Customer = {
    id: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0101" as CustomerId,
    ...draftOf(COMPANY),
    active: true,
    inUse: false,
    createdAt: "2026-11-02T13:00:00Z",
    updatedAt: "2026-11-02T13:00:00Z",
    version: 1,
  };

  it("fill the form with the punctuation of each field", () => {
    expect(fieldsOf(customer)).toEqual(COMPANY);
  });

  it("differ only where the API would keep another value", () => {
    expect(
      differentFields(COMPANY, { ...COMPANY, city: " Belo Horizonte " }),
    ).toEqual([]);
    expect(
      differentFields(COMPANY, { ...COMPANY, kind: "PERSON", state: "SP" }),
    ).toEqual(["kind", "state"]);
  });

  it("read and are named as the person sees them", () => {
    expect(readableValue("kind", COMPANY)).toBe("Pessoa jurídica");
    expect(readableValue("complement", COMPANY)).toBe("(vazio)");
    expect(customerFieldLabel("name", "COMPANY")).toBe("Razão social");
    expect(customerFieldLabel("document", "PERSON")).toBe("CPF");
  });
});
