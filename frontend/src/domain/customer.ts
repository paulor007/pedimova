import type { DocumentKind } from "../lib/documents";
import type { Address } from "./address";
import type { IsoDateTime } from "./common";
import type { CustomerId } from "./ids";

export type CustomerKind = "PERSON" | "COMPANY";

/** Texts and document of each kind; T08 swaps the labels when the kind changes. */
export const CUSTOMER_KIND: Record<
  CustomerKind,
  { label: string; nameLabel: string; document: DocumentKind }
> = {
  PERSON: { label: "Pessoa física", nameLabel: "Nome", document: "CPF" },
  COMPANY: {
    label: "Pessoa jurídica",
    nameLabel: "Razão social",
    document: "CNPJ",
  },
};

/** A customer of the company (RF03, RF04, RN17). */
export type Customer = Readonly<{
  id: CustomerId;
  kind: CustomerKind;
  /** Full name or company name, depending on the kind */
  name: string;
  /** CPF or CNPJ as normalizeDocument leaves it; unique (RN17) */
  document: string;
  /** Required, because it receives the notifications (RN17) */
  email: string;
  /** Digits only, with the area code */
  phone: string;
  address: Address;
  /** Only active customers place new orders */
  active: boolean;
  /**
   * An order already used it, even if it was cancelled later: from then on
   * it is deactivated, never deleted (RN17)
   */
  inUse: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  /** Goes up on every change; a change based on an older one is refused */
  version: number;
}>;
