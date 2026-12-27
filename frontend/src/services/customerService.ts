import type { Customer, CustomerKind } from "../domain/customer";
import type { CustomerId } from "../domain/ids";
import type { Page } from "../lib/pagination";
import { masterdataInputRules } from "./masterdataApi";
import type { OrderSummary } from "./orderService";
import type { CallOptions, ListQuery } from "./serviceCall";

/**
 * The demonstration sorts by both; the API of customers sorts by name only,
 * since the orders come with the order service (E4).
 */
export const CUSTOMER_SORT_COLUMNS = ["name", "orderCount"] as const;

export type CustomerSortColumn = (typeof CUSTOMER_SORT_COLUMNS)[number];

/** What the customer list asks for (RF04). An empty query lists all, by name. */
export type CustomerQuery = ListQuery<CustomerSortColumn> &
  Readonly<{
    /** Part of the name, or of the document with or without punctuation */
    search?: string;
    /** Only active or only inactive customers; none means both */
    active?: boolean;
  }>;

/** A line of the customer list: what T07 shows of each customer. */
export type CustomerSummary = Readonly<{
  id: CustomerId;
  kind: CustomerKind;
  name: string;
  document: string;
  email: string;
  phone: string;
  active: boolean;
  /** Orders of the customer, or null where the orders are not known (E4) */
  orderCount: number | null;
}>;

/** A customer with the history of their orders (RF05, T08). */
export type CustomerDetail = Readonly<{
  customer: Customer;
  /**
   * Newest first, or null where the orders are not known: the API of
   * customers has no orders, which come with the order service (E4).
   */
  orders: readonly OrderSummary[] | null;
  /** What the paid orders add up to, or null with the orders */
  totalBoughtCents: number | null;
}>;

/**
 * The limits of each field of a customer and of its address, as the API
 * checks them, read from its contract: the form helps to fill within them,
 * and the API decides.
 */
export const CUSTOMER_FIELD_RULES = masterdataInputRules.CustomerInput;
export const ADDRESS_FIELD_RULES = masterdataInputRules.AddressInput;

/** What T08 sends to create or change a customer. */
export type CustomerDraft = Readonly<
  Pick<Customer, "kind" | "name" | "document" | "email" | "phone" | "address">
>;

/**
 * Customers as the screens see them. A write rejects with a ServiceError:
 * INVALID with the fields the API refused, such as a document already
 * taken; OUTDATED when the customer changed after it was read; NOT_FOUND
 * when it no longer exists; UNAVAILABLE when the API does not answer. A
 * deletion also rejects with IN_USE and UNCONFIRMED.
 */
export type CustomerService = Readonly<{
  list: (
    query: CustomerQuery,
    options?: CallOptions,
  ) => Promise<Page<CustomerSummary>>;
  /** The customer with that id, or null when there is none */
  get: (
    id: CustomerId,
    options?: CallOptions,
  ) => Promise<CustomerDetail | null>;
  /** Creates the customer, active, and answers it as saved */
  create: (draft: CustomerDraft, options?: CallOptions) => Promise<Customer>;
  /** Changes the customer over the version it was read in */
  update: (
    customer: Pick<Customer, "id" | "version">,
    draft: CustomerDraft,
    options?: CallOptions,
  ) => Promise<Customer>;
  /** Lets the customer place orders again; nothing if already active */
  activate: (id: CustomerId, options?: CallOptions) => Promise<void>;
  /** Keeps the customer from new orders; it can be activated again */
  deactivate: (id: CustomerId, options?: CallOptions) => Promise<void>;
  /**
   * Deletes the customer for good, over the version it was read in, only if
   * it was never used (RN17). The confirmation is what the person typed:
   * its document, without punctuation.
   */
  delete: (
    customer: Pick<Customer, "id" | "version">,
    confirmation: string,
    options?: CallOptions,
  ) => Promise<void>;
}>;
