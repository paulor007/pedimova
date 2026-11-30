/** The 27 federative units, by code. */
export const BRAZILIAN_STATES = [
  "AC",
  "AL",
  "AM",
  "AP",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MG",
  "MS",
  "MT",
  "PA",
  "PB",
  "PE",
  "PI",
  "PR",
  "RJ",
  "RN",
  "RO",
  "RR",
  "RS",
  "SC",
  "SE",
  "SP",
  "TO",
] as const;

export type BrazilianState = (typeof BRAZILIAN_STATES)[number];

/** Delivery address of a customer (RF03, fields of T08). */
export type Address = Readonly<{
  /** CEP: eight digits, without punctuation */
  postalCode: string;
  street: string;
  /** Text, because addresses have numbers such as "S/N" or "120-A" */
  number: string;
  complement: string | null;
  district: string;
  city: string;
  state: BrazilianState;
}>;
