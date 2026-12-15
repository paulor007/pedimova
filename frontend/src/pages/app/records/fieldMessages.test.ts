import { describe, expect, it } from "vitest";

import { errorsFromApi, messageForRule, tooLong } from "./fieldMessages";

const MESSAGES = {
  required: "Informe o código.",
  format: "Use letras maiúsculas e números.",
  tooLong: tooLong(32),
  taken: "Já existe um cadastro com este código.",
};

describe("the message of a rule the API applied", () => {
  it.each([
    ["NotBlank", "Informe o código."],
    ["NotNull", "Informe o código."],
    ["NotEmpty", "Informe o código."],
    ["Size", "Use no máximo 32 caracteres."],
    ["Unique", "Já existe um cadastro com este código."],
    ["Pattern", "Use letras maiúsculas e números."],
    ["Email", "Use letras maiúsculas e números."],
    ["ValidDocument", "Use letras maiúsculas e números."],
    ["Enum", "Use letras maiúsculas e números."],
    ["Type", "Use letras maiúsculas e números."],
    ["PositiveOrZero", "Use zero ou um número maior."],
    ["Min", "Use zero ou um número maior."],
    ["SomethingNew", "Confira este campo."],
  ])("for %s says %s", (rule, message) => {
    expect(messageForRule(rule, MESSAGES)).toBe(message);
  });

  it("has a general text for a field without its own", () => {
    expect(messageForRule("Size", { required: "Informe." })).toBe(
      "Este campo passou do limite de caracteres.",
    );
    expect(messageForRule("Unique", { required: "Informe." })).toBe(
      "Este valor já está em uso em outro cadastro.",
    );
    expect(messageForRule("Pattern", { required: "Informe." })).toBe(
      "Confira o formato deste campo.",
    );
  });
});

describe("the errors of the API in a form", () => {
  const messagesOf = (field: string) =>
    field === "code" ? (["code", MESSAGES] as const) : null;

  it("keeps the first rule of each field", () => {
    expect(
      errorsFromApi(
        [
          { field: "code", rule: "Unique" },
          { field: "code", rule: "Size" },
        ],
        messagesOf,
      ),
    ).toEqual({
      errors: { code: "Já existe um cadastro com este código." },
      unplaced: false,
    });
  });

  it("tells about a field it could not place", () => {
    expect(
      errorsFromApi([{ field: "fax", rule: "Pattern" }], messagesOf),
    ).toEqual({ errors: {}, unplaced: true });
  });
});
