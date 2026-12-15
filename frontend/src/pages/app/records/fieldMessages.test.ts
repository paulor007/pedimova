import { describe, expect, it } from "vitest";

import { errorsFromApi, messageForRule, tooLong } from "./fieldMessages";

const MESSAGES = {
  required: "Informe o e-mail.",
  format: "Use um e-mail como nome@empresa.com.br.",
  tooLong: tooLong(254),
  taken: "Já existe um cliente com este e-mail.",
};

describe("the message of a rule the API applied", () => {
  it.each([
    ["NotBlank", "Informe o e-mail."],
    ["NotNull", "Informe o e-mail."],
    ["NotEmpty", "Informe o e-mail."],
    ["Size", "Use no máximo 254 caracteres."],
    ["Unique", "Já existe um cliente com este e-mail."],
    ["Pattern", "Use um e-mail como nome@empresa.com.br."],
    ["Email", "Use um e-mail como nome@empresa.com.br."],
    ["ValidDocument", "Use um e-mail como nome@empresa.com.br."],
    ["Enum", "Use um e-mail como nome@empresa.com.br."],
    ["Type", "Use um e-mail como nome@empresa.com.br."],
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
    field === "email" ? (["email", MESSAGES] as const) : null;

  it("keeps the first rule of each field", () => {
    expect(
      errorsFromApi(
        [
          { field: "email", rule: "Unique" },
          { field: "email", rule: "Size" },
        ],
        messagesOf,
      ),
    ).toEqual({
      errors: { email: "Já existe um cliente com este e-mail." },
      unplaced: false,
    });
  });

  it("tells about a field it could not place", () => {
    expect(
      errorsFromApi([{ field: "fax", rule: "Pattern" }], messagesOf),
    ).toEqual({ errors: {}, unplaced: true });
  });
});
