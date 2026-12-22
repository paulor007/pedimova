import type { FieldProblem } from "../../../services/serviceCall";

/** What a field says, in Portuguese and next to it, for each kind of rule. */
export type FieldMessages = Readonly<{
  /** The field was left empty */
  required: string;
  /** The value does not have the shape the field takes */
  format?: string;
  /** The value is longer than the field takes */
  tooLong?: string;
  /** Another record already has this value */
  taken?: string;
}>;

/**
 * The message for a rule the API applied to a field. The rules have the
 * names of Bean Validation, which the API keeps (ADR 0011), and Enum and
 * Type for a value it could not read.
 */
export function messageForRule(rule: string, messages: FieldMessages): string {
  switch (rule) {
    case "NotBlank":
    case "NotNull":
    case "NotEmpty":
      return messages.required;
    case "Size":
      return messages.tooLong ?? "Este campo passou do limite de caracteres.";
    case "Unique":
      return messages.taken ?? "Este valor já está em uso em outro cadastro.";
    case "PositiveOrZero":
    case "Min":
      return "Use zero ou um número maior.";
    case "Pattern":
    case "Email":
    case "ValidDocument":
    case "Enum":
    case "Type":
      return messages.format ?? "Confira o formato deste campo.";
    default:
      return "Confira este campo.";
  }
}

/** The text of a field longer than its limit. */
export function tooLong(maxLength: number): string {
  return `Use no máximo ${maxLength} caracteres.`;
}

/**
 * The errors the API gave, placed in the fields of a form. The first rule
 * of a field wins; a field the form does not show is reported apart, so
 * the screen can say that something it cannot point at was refused.
 */
export function errorsFromApi<Field extends string>(
  problems: readonly FieldProblem[],
  messagesOf: (field: string) => Readonly<[Field, FieldMessages]> | null,
): Readonly<{ errors: Partial<Record<Field, string>>; unplaced: boolean }> {
  const errors: Partial<Record<Field, string>> = {};
  let unplaced = false;

  for (const problem of problems) {
    const target = messagesOf(problem.field);
    if (target === null) {
      unplaced = true;
      continue;
    }
    const [field, messages] = target;
    errors[field] ??= messageForRule(problem.rule, messages);
  }

  return { errors, unplaced };
}
