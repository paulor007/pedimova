import type { ProductId } from "../domain/ids";
import type { StockMovement } from "../domain/inventory";
import { availableQuantity, stockAlert } from "../domain/inventoryRules";
import type { PlatformData } from "../domain/platformData";
import type { Product } from "../domain/product";
import type { Page } from "../lib/pagination";
import type { PlatformStore } from "../storage/platformStore";
import { refuseWrite, serve, type DemoBackend } from "./demoBackend";
import { pageOf, sameAs, textMatches } from "./demoListing";
import { balanceOf } from "./demoProductService";
import type {
  BalanceQuery,
  InventoryService,
  MovementQuery,
  MovementRow,
  StockRow,
} from "./inventoryService";

const BALANCES_FAILURE = "Não foi possível carregar o estoque agora.";
const MOVEMENTS_FAILURE = "Não foi possível carregar as movimentações agora.";

function productOf(data: PlatformData, id: ProductId): Product {
  const product = data.products.find((p) => p.id === id);
  if (product === undefined) {
    throw new Error(`No product ${id}`);
  }
  return product;
}

function stockRow(data: PlatformData, product: Product): StockRow {
  const balance = balanceOf(data, product);
  return {
    productId: product.id,
    sku: product.sku,
    name: product.name,
    active: product.active,
    physical: balance.physical,
    reserved: balance.reserved,
    available: availableQuantity(balance),
    minimum: product.minimumStock,
    alert: stockAlert(balance, product.minimumStock),
  };
}

function listBalances(data: PlatformData, query: BalanceQuery): Page<StockRow> {
  const rows = data.products
    .filter(({ id }) => query.productIds?.includes(id) ?? true)
    .filter((product) => textMatches(query.search, product.name, product.sku))
    .map((product) => stockRow(data, product))
    // Out of stock is below the minimum too, and needs stock the most. Nobody
    // buys more of an inactive product, which no new order takes (RN02).
    .filter(
      (row) =>
        query.belowMinimum !== true || (row.active && row.alert !== "NORMAL"),
    );
  return pageOf(
    rows,
    query,
    { sku: (row) => row.sku, available: (row) => row.available },
    { sortColumn: "sku", direction: "asc" },
  );
}

function movementRow(data: PlatformData, movement: StockMovement): MovementRow {
  const product = productOf(data, movement.productId);
  const line = {
    id: movement.id,
    at: movement.at,
    product: { id: product.id, sku: product.sku, name: product.name },
    kind: movement.kind,
    quantity: movement.quantity,
    availableAfter: movement.availableAfter,
  };
  return movement.kind === "ADJUSTMENT"
    ? {
        ...line,
        adjustment: movement.adjustment,
        reason: movement.reason,
        origin: { kind: "USER", name: movement.actor.name },
      }
    : {
        ...line,
        adjustment: null,
        reason: null,
        origin: { kind: "ORDER", number: movement.orderNumber },
      };
}

function listMovements(
  data: PlatformData,
  query: MovementQuery,
): Page<MovementRow> {
  const rows = data.movements
    .filter((movement) => sameAs(movement.productId, query.productId))
    .map((movement) => movementRow(data, movement));
  // Movements are recorded as they happen and never change (RF10): the order
  // of recording is the order of time, and it also settles movements of the
  // same second, such as the items of one order.
  const recorded = new Map(
    data.movements.map((m, position) => [m.id, position]),
  );
  return pageOf(
    rows,
    query,
    { at: (row) => recorded.get(row.id) ?? -1 },
    { sortColumn: "at", direction: "desc" },
  );
}

/** The stock of the demonstration, answered from the platform store. */
export function demoInventoryService(
  store: PlatformStore,
  backend: DemoBackend,
): InventoryService {
  return {
    balances: (query, { signal } = {}) =>
      serve(
        backend,
        { area: "INVENTORY", failure: BALANCES_FAILURE, signal },
        async () => listBalances(await store.read(), query),
      ),
    balance: (id, { signal } = {}) =>
      serve(
        backend,
        { area: "INVENTORY", failure: BALANCES_FAILURE, signal },
        async () => {
          const data = await store.read();
          const product = data.products.find((p) => p.id === id);
          return product === undefined ? null : stockRow(data, product);
        },
      ),
    movements: (query, { signal } = {}) =>
      serve(
        backend,
        { area: "INVENTORY", failure: MOVEMENTS_FAILURE, signal },
        async () => listMovements(await store.read(), query),
      ),
    adjust: (_draft, { signal } = {}) =>
      refuseWrite(backend, { area: "INVENTORY", signal }),
  };
}
