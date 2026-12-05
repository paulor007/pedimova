import type { ProductId } from "../domain/ids";
import type { Product, ProductCategory } from "../domain/product";
import type { Page } from "../lib/pagination";
import type { CallOptions, ListQuery } from "./serviceCall";

export const PRODUCT_SORT_COLUMNS = ["sku", "name", "price"] as const;

export type ProductSortColumn = (typeof PRODUCT_SORT_COLUMNS)[number];

/** What the product list asks for (RF07). An empty query lists all, by SKU. */
export type ProductQuery = ListQuery<ProductSortColumn> &
  Readonly<{
    /** Part of the name or of the SKU */
    search?: string;
    category?: ProductCategory;
    /** Only active or only inactive products; none means both */
    active?: boolean;
  }>;

/** A line of the product list: what T09 shows of each product. */
export type ProductSummary = Readonly<{
  id: ProductId;
  sku: string;
  name: string;
  category: ProductCategory;
  priceCents: number;
  /** Units that new orders can still take */
  available: number;
  active: boolean;
}>;

/** Products as the screens see them; the backend will keep this contract. */
export type ProductService = Readonly<{
  list: (
    query: ProductQuery,
    options?: CallOptions,
  ) => Promise<Page<ProductSummary>>;
  /** The product with that id, as T10 edits it, or null when there is none */
  get: (id: ProductId, options?: CallOptions) => Promise<Product | null>;
}>;
