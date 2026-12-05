import type { Customer, CustomerKind } from "../domain/customer";
import type { CustomerId } from "../domain/ids";
import type { Page } from "../lib/pagination";
import type { OrderSummary } from "./orderService";
import type { CallOptions, ListQuery } from "./serviceCall";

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
  orderCount: number;
}>;

/** A customer with the history of their orders (RF05, T08). */
export type CustomerDetail = Readonly<{
  customer: Customer;
  /** Newest first */
  orders: readonly OrderSummary[];
  /** What the paid orders add up to; cancelled and unpaid ones stay out */
  totalBoughtCents: number;
}>;

/** Customers as the screens see them; the backend will keep this contract. */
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
}>;
