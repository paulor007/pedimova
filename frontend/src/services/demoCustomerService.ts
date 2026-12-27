import type { Customer } from "../domain/customer";
import type { CustomerId } from "../domain/ids";
import type { OrderStatus } from "../domain/orderStatus";
import type { PlatformData } from "../domain/platformData";
import { normalizeDocument } from "../lib/documents";
import type { Page } from "../lib/pagination";
import { sortRows } from "../lib/sort";
import type { PlatformStore } from "../storage/platformStore";
import type {
  CustomerDetail,
  CustomerQuery,
  CustomerService,
  CustomerSortColumn,
  CustomerSummary,
} from "./customerService";
import { refuseWrite, serve, type DemoBackend } from "./demoBackend";
import { pageOf, sameAs, textMatches, type SortValues } from "./demoListing";
import { orderSummary } from "./demoOrderService";

const LIST_FAILURE = "Não foi possível carregar os clientes agora.";
const DETAIL_FAILURE = "Não foi possível carregar o cliente agora.";

/**
 * Orders the customer has bought: paid and not cancelled. A cancelled order
 * was never paid or got its money back (RN15); one awaiting payment is not
 * bought yet.
 */
const BOUGHT: readonly OrderStatus[] = [
  "PAID",
  "PICKING",
  "SHIPPED",
  "DELIVERED",
];

function matches(customer: Customer, query: CustomerQuery): boolean {
  // "12.345.678" finds the document kept as "12345678…".
  const document = normalizeDocument(query.search ?? "");
  return (
    (textMatches(query.search, customer.name) ||
      (document !== "" && customer.document.includes(document))) &&
    sameAs(customer.active, query.active)
  );
}

const SORT_VALUES: SortValues<CustomerSummary, CustomerSortColumn> = {
  name: (row) => row.name,
  // The demonstration always knows the orders of each customer.
  orderCount: (row) => row.orderCount ?? 0,
};

function listCustomers(
  data: PlatformData,
  query: CustomerQuery,
): Page<CustomerSummary> {
  const rows = data.customers
    .filter((customer) => matches(customer, query))
    .map((customer) => ({
      id: customer.id,
      kind: customer.kind,
      name: customer.name,
      document: customer.document,
      email: customer.email,
      phone: customer.phone,
      active: customer.active,
      orderCount: data.orders.filter((o) => o.customer.id === customer.id)
        .length,
    }));
  return pageOf(rows, query, SORT_VALUES, {
    sortColumn: "name",
    direction: "asc",
  });
}

function customerDetail(
  data: PlatformData,
  id: CustomerId,
): CustomerDetail | null {
  const customer = data.customers.find((c) => c.id === id);
  if (customer === undefined) {
    return null;
  }
  const orders = data.orders
    .filter((order) => order.customer.id === id)
    .map(orderSummary);
  return {
    customer,
    orders: sortRows(orders, (o) => Date.parse(o.createdAt), "desc"),
    totalBoughtCents: orders
      .filter((order) => BOUGHT.includes(order.status))
      .reduce((total, order) => total + order.totalCents, 0),
  };
}

/** The customers of the demonstration, answered from the platform store. */
export function demoCustomerService(
  store: PlatformStore,
  backend: DemoBackend,
): CustomerService {
  return {
    list: (query, { signal } = {}) =>
      serve(
        backend,
        { area: "CUSTOMERS", failure: LIST_FAILURE, signal },
        async () => listCustomers(await store.read(), query),
      ),
    get: (id, { signal } = {}) =>
      serve(
        backend,
        { area: "CUSTOMERS", failure: DETAIL_FAILURE, signal },
        async () => customerDetail(await store.read(), id),
      ),
    create: (_draft, { signal } = {}) =>
      refuseWrite(backend, { area: "CUSTOMERS", signal }),
    update: (_record, _draft, { signal } = {}) =>
      refuseWrite(backend, { area: "CUSTOMERS", signal }),
    activate: (_id, { signal } = {}) =>
      refuseWrite(backend, { area: "CUSTOMERS", signal }),
    deactivate: (_id, { signal } = {}) =>
      refuseWrite(backend, { area: "CUSTOMERS", signal }),
    delete: (_record, _confirmation, { signal } = {}) =>
      refuseWrite(backend, { area: "CUSTOMERS", signal }),
  };
}
