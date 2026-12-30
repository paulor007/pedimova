import type { BrazilianState } from "../../../domain/address";
import type { CustomerKind } from "../../../domain/customer";
import { withCheckDigits } from "../../../lib/documents";
import { normalizeText } from "../../../lib/text";
import {
  documentInput,
  phoneInput,
  postalCodeInput,
  type CustomerFields,
} from "./customerForm";

const FIRST_NAMES = [
  "Aurora",
  "Benício",
  "Cecília",
  "Davi",
  "Elisa",
  "Heitor",
  "Isadora",
  "Joaquim",
  "Lívia",
  "Murilo",
  "Noemi",
  "Tomás",
];
const LAST_NAMES = [
  "Azevedo",
  "Brandão",
  "Campos",
  "Drummond",
  "Figueira",
  "Machado",
  "Nogueira",
  "Queiroz",
  "Sampaio",
  "Teles",
];
const BUSINESSES = [
  "Mercado",
  "Padaria",
  "Livraria",
  "Café",
  "Hotel",
  "Oficina",
];
const BUSINESS_NAMES = [
  "Estrela do Vale",
  "Bom Caminho",
  "Lua Nova",
  "Três Pontes",
  "Beira do Rio",
  "Pé de Serra",
];
const PLACES: readonly Readonly<{
  postalCode: string;
  street: string;
  district: string;
  city: string;
  state: BrazilianState;
  area: string;
}>[] = [
  {
    postalCode: "30110000",
    street: "Rua das Acácias",
    district: "Centro",
    city: "Belo Horizonte",
    state: "MG",
    area: "31",
  },
  {
    postalCode: "05422001",
    street: "Rua dos Ipês",
    district: "Pinheiros",
    city: "São Paulo",
    state: "SP",
    area: "11",
  },
  {
    postalCode: "40140110",
    street: "Rua do Farol",
    district: "Barra",
    city: "Salvador",
    state: "BA",
    area: "71",
  },
  {
    postalCode: "90040060",
    street: "Avenida das Laranjeiras",
    district: "Farroupilha",
    city: "Porto Alegre",
    state: "RS",
    area: "51",
  },
];

/**
 * A customer nobody is, for who tries the form in the public demonstration
 * (ADR 0039). The document passes the check digits and was drawn; the e-mail
 * is of a domain kept for examples, and the phone starts with 555.
 */
export function fictitiousCustomer(
  kind: CustomerKind,
  /** From 0 to just under 1, as Math.random */
  random: () => number = Math.random,
): CustomerFields {
  const pick = <T>(options: readonly T[]): T =>
    options[Math.floor(random() * options.length)];
  const digits = (count: number) =>
    Array.from({ length: count }, () => Math.floor(random() * 10)).join("");

  const place = pick(PLACES);
  const name =
    kind === "PERSON"
      ? `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)} ${pick(LAST_NAMES)}`
      : `${pick(BUSINESSES)} ${pick(BUSINESS_NAMES)} Ltda`;
  const mailbox = normalizeText(name).replace(/\s+/g, ".");

  return {
    kind,
    name,
    document: documentInput(
      kind,
      // The first digit is not the others, so they are never all the same.
      withCheckDigits(
        kind === "PERSON" ? `10${digits(7)}` : `10${digits(6)}0001`,
      ),
    ),
    email: `${mailbox}@exemplo.com.br`,
    phone: phoneInput(
      `${place.area}${kind === "PERSON" ? "99" : "3"}555${digits(4)}`,
    ),
    postalCode: postalCodeInput(place.postalCode),
    street: place.street,
    number: String(1 + Math.floor(random() * 1500)),
    complement: "",
    district: place.district,
    city: place.city,
    state: place.state,
  };
}
