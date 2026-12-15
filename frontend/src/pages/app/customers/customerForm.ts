import { BRAZILIAN_STATES, type BrazilianState } from "../../../domain/address";
import {
  CUSTOMER_KIND,
  type Customer,
  type CustomerKind,
} from "../../../domain/customer";
import {
  isValidCnpj,
  isValidCpf,
  normalizeDocument,
} from "../../../lib/documents";
import {
  applyPattern,
  maskCep,
  maskPhone,
  onlyDigits,
} from "../../../lib/masks";
import {
  ADDRESS_FIELD_RULES,
  CUSTOMER_FIELD_RULES,
  type CustomerDraft,
} from "../../../services/customerService";
import type { FieldProblem } from "../../../services/serviceCall";
import {
  errorsFromApi,
  tooLong,
  type FieldMessages,
} from "../records/fieldMessages";

/** The fields of T08 as the person fills them, the address among them. */
export type CustomerFields = {
  kind: CustomerKind;
  name: string;
  /** With the punctuation of its kind, as it is shown */
  document: string;
  email: string;
  /** With the punctuation, as it is shown */
  phone: string;
  /** With the hyphen, as it is shown */
  postalCode: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: BrazilianState | "";
};

export type CustomerField = keyof CustomerFields;

export type CustomerErrors = Partial<Record<CustomerField, string>>;

/** In the order of the form, so that the first error gets the focus. */
export const CUSTOMER_FIELDS: readonly CustomerField[] = [
  "kind",
  "name",
  "document",
  "email",
  "phone",
  "postalCode",
  "street",
  "number",
  "complement",
  "district",
  "city",
  "state",
];

const ADDRESS_FIELDS = new Set<CustomerField>([
  "postalCode",
  "street",
  "number",
  "complement",
  "district",
  "city",
  "state",
]);

/** The label of each field; name and document follow the kind. */
export function customerFieldLabel(
  field: CustomerField,
  kind: CustomerKind,
): string {
  switch (field) {
    case "kind":
      return "Tipo de cliente";
    case "name":
      return CUSTOMER_KIND[kind].nameLabel;
    case "document":
      return CUSTOMER_KIND[kind].document;
    case "email":
      return "E-mail";
    case "phone":
      return "Telefone";
    case "postalCode":
      return "CEP";
    case "street":
      return "Rua";
    case "number":
      return "Número";
    case "complement":
      return "Complemento";
    case "district":
      return "Bairro";
    case "city":
      return "Cidade";
    case "state":
      return "UF";
  }
}

export const EMPTY_CUSTOMER: CustomerFields = {
  kind: "PERSON",
  name: "",
  document: "",
  email: "",
  phone: "",
  postalCode: "",
  street: "",
  number: "",
  complement: "",
  district: "",
  city: "",
  state: "",
};

const RULES = CUSTOMER_FIELD_RULES;
const ADDRESS = ADDRESS_FIELD_RULES;

const DOCUMENT_PATTERN: Record<CustomerKind, string> = {
  PERSON: "###.###.###-##",
  COMPANY: "##.###.###/####-##",
};

/**
 * The document as it is typed, with the punctuation of the kind: a CPF
 * takes 11 digits; a CNPJ takes 14 characters, the first 12 of which may
 * be letters (CNPJ alfanumérico).
 */
export function documentInput(kind: CustomerKind, typed: string): string {
  const characters =
    kind === "PERSON"
      ? onlyDigits(typed).slice(0, 11)
      : normalizeDocument(typed).slice(0, 14);
  return applyPattern(characters, DOCUMENT_PATTERN[kind]);
}

/** The phone as it is typed: DDD and number, up to 11 digits. */
export function phoneInput(typed: string): string {
  return maskPhone(onlyDigits(typed).slice(0, 11));
}

/** The CEP as it is typed: 8 digits. */
export function postalCodeInput(typed: string): string {
  return maskCep(onlyDigits(typed).slice(0, 8));
}

function documentMessages(kind: CustomerKind): FieldMessages {
  const document = CUSTOMER_KIND[kind].document;
  return {
    required: `Informe o ${document}.`,
    format:
      kind === "PERSON"
        ? "CPF inválido. Confira os 11 dígitos."
        : "CNPJ inválido. Confira os 14 caracteres.",
    taken: `Já existe um cliente com este ${document}.`,
  };
}

function messagesOf(field: CustomerField, kind: CustomerKind): FieldMessages {
  switch (field) {
    case "kind":
      return {
        required: "Escolha o tipo de cliente.",
        format: "Escolha pessoa física ou jurídica.",
      };
    case "name":
      return {
        required:
          kind === "PERSON" ? "Informe o nome." : "Informe a razão social.",
        tooLong: tooLong(RULES.name.maxLength),
      };
    case "document":
      return documentMessages(kind);
    case "email":
      return {
        // The e-mail receives the notifications of the orders (RN17).
        required: "Informe o e-mail, que recebe os avisos dos pedidos.",
        format: "Use um e-mail como nome@empresa.com.br.",
        tooLong: tooLong(RULES.email.maxLength),
        taken: "Já existe um cliente com este e-mail.",
      };
    case "phone":
      return {
        required: "Informe o telefone com DDD.",
        format: "Use o DDD e o número, com 10 ou 11 dígitos.",
      };
    case "postalCode":
      return {
        required: "Informe o CEP.",
        format: "Use os 8 dígitos do CEP.",
      };
    case "street":
      return {
        required: "Informe a rua.",
        tooLong: tooLong(ADDRESS.street.maxLength),
      };
    case "number":
      return {
        required: "Informe o número, ou S/N.",
        tooLong: tooLong(ADDRESS.number.maxLength),
      };
    case "complement":
      return {
        required: "Informe o complemento.",
        tooLong: tooLong(ADDRESS.complement.maxLength),
      };
    case "district":
      return {
        required: "Informe o bairro.",
        tooLong: tooLong(ADDRESS.district.maxLength),
      };
    case "city":
      return {
        required: "Informe a cidade.",
        tooLong: tooLong(ADDRESS.city.maxLength),
      };
    case "state":
      return {
        required: "Escolha a UF.",
        format: "Escolha uma UF da lista.",
      };
  }
}

/** The fields of a customer already saved. */
export function fieldsOf(customer: Customer): CustomerFields {
  const { address } = customer;
  return {
    kind: customer.kind,
    name: customer.name,
    document: documentInput(customer.kind, customer.document),
    email: customer.email,
    phone: phoneInput(customer.phone),
    postalCode: postalCodeInput(address.postalCode),
    street: address.street,
    number: address.number,
    complement: address.complement ?? "",
    district: address.district,
    city: address.city,
    state: address.state,
  };
}

/** The e-mail rule of the API: something, an at sign, something. */
const EMAIL = /^[^@\s]+@[^@\s]+$/;

/** A required text within its limit. */
function checkText(
  errors: CustomerErrors,
  field: CustomerField,
  value: string,
  maxLength: number,
  kind: CustomerKind,
  required = true,
) {
  const text = value.trim();
  if (required && text === "") {
    errors[field] = messagesOf(field, kind).required;
  } else if (text.length > maxLength) {
    errors[field] = messagesOf(field, kind).tooLong;
  }
}

/**
 * The errors the form can see before sending: the rules the API checks,
 * with the limits read from its contract. The API checks them again, and
 * decides what only it knows, such as a document already taken.
 */
export function validateCustomer(fields: CustomerFields): CustomerErrors {
  const errors: CustomerErrors = {};
  const { kind } = fields;

  checkText(errors, "name", fields.name, RULES.name.maxLength, kind);

  const document = normalizeDocument(fields.document);
  if (document === "") {
    errors.document = documentMessages(kind).required;
  } else if (
    kind === "PERSON" ? !isValidCpf(document) : !isValidCnpj(document)
  ) {
    errors.document = documentMessages(kind).format;
  }

  const email = fields.email.trim();
  if (email === "") {
    errors.email = messagesOf("email", kind).required;
  } else if (email.length > RULES.email.maxLength) {
    errors.email = messagesOf("email", kind).tooLong;
  } else if (!EMAIL.test(email)) {
    errors.email = messagesOf("email", kind).format;
  }

  const phone = onlyDigits(fields.phone);
  if (phone === "") {
    errors.phone = messagesOf("phone", kind).required;
  } else if (!new RegExp(RULES.phone.pattern).test(phone)) {
    errors.phone = messagesOf("phone", kind).format;
  }

  const postalCode = onlyDigits(fields.postalCode);
  if (postalCode === "") {
    errors.postalCode = messagesOf("postalCode", kind).required;
  } else if (!new RegExp(ADDRESS.postalCode.pattern).test(postalCode)) {
    errors.postalCode = messagesOf("postalCode", kind).format;
  }

  checkText(errors, "street", fields.street, ADDRESS.street.maxLength, kind);
  checkText(errors, "number", fields.number, ADDRESS.number.maxLength, kind);
  checkText(
    errors,
    "complement",
    fields.complement,
    ADDRESS.complement.maxLength,
    kind,
    false,
  );
  checkText(
    errors,
    "district",
    fields.district,
    ADDRESS.district.maxLength,
    kind,
  );
  checkText(errors, "city", fields.city, ADDRESS.city.maxLength, kind);

  if (fields.state === "") {
    errors.state = messagesOf("state", kind).required;
  }

  return errors;
}

/** What goes to the API, from fields without errors: no punctuation. */
export function draftOf(fields: CustomerFields): CustomerDraft {
  if (fields.state === "") {
    throw new Error("A customer needs a state before it is sent");
  }
  const complement = fields.complement.trim();
  return {
    kind: fields.kind,
    name: fields.name.trim(),
    document: normalizeDocument(fields.document),
    email: fields.email.trim(),
    phone: onlyDigits(fields.phone),
    address: {
      postalCode: onlyDigits(fields.postalCode),
      street: fields.street.trim(),
      number: fields.number.trim(),
      complement: complement === "" ? null : complement,
      district: fields.district.trim(),
      city: fields.city.trim(),
      state: fields.state,
    },
  };
}

/**
 * The fields the API refused, with the message of each one. The API points
 * at the fields of the address under "address", as in address.postalCode.
 */
export function customerErrorsFromApi(
  problems: readonly FieldProblem[],
  kind: CustomerKind,
) {
  return errorsFromApi<CustomerField>(problems, (path) => {
    const [first, second] = path.split(".");
    const field = first === "address" ? second : path;
    const known = CUSTOMER_FIELDS.find(
      (candidate) =>
        candidate === field &&
        ADDRESS_FIELDS.has(candidate) === (first === "address"),
    );
    return known ? [known, messagesOf(known, kind)] : null;
  });
}

/** How a field reads, to tell its current value in a version conflict. */
export function readableValue(field: CustomerField, fields: CustomerFields) {
  switch (field) {
    case "kind":
      return CUSTOMER_KIND[fields.kind].label;
    case "complement":
      return fields.complement.trim() === "" ? "(vazio)" : fields.complement;
    default:
      return fields[field] === "" ? "—" : fields[field];
  }
}

/** The fields whose values differ, as the API would keep them. */
export function differentFields(
  one: CustomerFields,
  other: CustomerFields,
): CustomerField[] {
  return CUSTOMER_FIELDS.filter(
    (field) =>
      readableValue(field, one).trim() !== readableValue(field, other).trim(),
  );
}

/** The 27 UFs, for the list of the form. */
export const STATE_OPTIONS = BRAZILIAN_STATES.map((state) => ({
  value: state,
  label: state,
}));
