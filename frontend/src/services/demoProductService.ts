import type { ProductId } from "../domain/ids";
import type { StockBalance } from "../domain/inventory";
import { availableQuantity } from "../domain/inventoryRules";
import type { Product } from "../domain/product";
import type { PlatformData } from "../domain/platformData";
import type { Page } from "../lib/pagination";
import type { PlatformStore } from "../storage/platformStore";
import { refuseWrite, serve, type DemoBackend } from "./demoBackend";
import { pageOf, sameAs, textMatches, type SortValues } from "./demoListing";
import type {
  ProductQuery,
  ProductService,
  ProductSortColumn,
  ProductSummary,
} from "./productService";

const LIST_FAILURE = "Não foi possível carregar os produtos agora.";
const DETAIL_FAILURE = "Não foi possível carregar o produto agora.";

/** The stock balance of a product; the invariants keep exactly one. */
export function balanceOf(data: PlatformData, product: Product): StockBalance {
  const balance = data.balances.find((b) => b.productId === product.id);
  if (balance === undefined) {
    throw new Error(`${product.sku} has no stock balance`);
  }
  return balance;
}

function matches(product: Product, query: ProductQuery): boolean {
  return (
    textMatches(query.search, product.name, product.sku) &&
    sameAs(product.category, query.category) &&
    sameAs(product.active, query.active)
  );
}

const SORT_VALUES: SortValues<ProductSummary, ProductSortColumn> = {
  sku: (row) => row.sku,
  name: (row) => row.name,
  price: (row) => row.priceCents,
};

function listProducts(
  data: PlatformData,
  query: ProductQuery,
): Page<ProductSummary> {
  const rows = data.products
    .filter((product) => matches(product, query))
    .map((product) => ({
      id: product.id,
      sku: product.sku,
      name: product.name,
      category: product.category,
      priceCents: product.priceCents,
      available: availableQuantity(balanceOf(data, product)),
      active: product.active,
    }));
  return pageOf(rows, query, SORT_VALUES, {
    sortColumn: "sku",
    direction: "asc",
  });
}

/** The products of the demonstration, answered from the platform store. */
export function demoProductService(
  store: PlatformStore,
  backend: DemoBackend,
): ProductService {
  return {
    list: (query, { signal } = {}) =>
      serve(
        backend,
        { area: "PRODUCTS", failure: LIST_FAILURE, signal },
        async () => listProducts(await store.read(), query),
      ),
    get: (id: ProductId, { signal } = {}) =>
      serve(
        backend,
        { area: "PRODUCTS", failure: DETAIL_FAILURE, signal },
        async () =>
          (await store.read()).products.find((p) => p.id === id) ?? null,
      ),
    create: (_draft, { signal } = {}) =>
      refuseWrite(backend, { area: "PRODUCTS", signal }),
    update: (_record, _draft, { signal } = {}) =>
      refuseWrite(backend, { area: "PRODUCTS", signal }),
    activate: (_id, { signal } = {}) =>
      refuseWrite(backend, { area: "PRODUCTS", signal }),
    deactivate: (_id, { signal } = {}) =>
      refuseWrite(backend, { area: "PRODUCTS", signal }),
    delete: (_record, _confirmation, { signal } = {}) =>
      refuseWrite(backend, { area: "PRODUCTS", signal }),
  };
}
