import type { ProductId } from "../domain/ids";
import type { Product, ProductCategory } from "../domain/product";
import type { Page } from "../lib/pagination";
import { masterdataInputRules } from "./masterdataApi";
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
  /**
   * Units that new orders can still take, or null where the stock is not
   * known: the API of products has no stock, which comes with the
   * inventory service (E3).
   */
  available: number | null;
  active: boolean;
}>;

/**
 * The limits of each field of a product, as the API checks them, read from
 * its contract: the form helps to fill within them, and the API decides.
 */
export const PRODUCT_FIELD_RULES = masterdataInputRules.ProductInput;

/** What T10 sends to create or change a product. */
export type ProductDraft = Readonly<
  Pick<
    Product,
    "sku" | "name" | "description" | "category" | "priceCents" | "minimumStock"
  >
>;

/**
 * Products as the screens see them. A write rejects with a ServiceError:
 * INVALID with the fields the API refused, such as a SKU already taken;
 * OUTDATED when the product changed after it was read; NOT_FOUND when it
 * no longer exists; UNAVAILABLE when the API does not answer. A deletion
 * also rejects with IN_USE and UNCONFIRMED.
 */
export type ProductService = Readonly<{
  list: (
    query: ProductQuery,
    options?: CallOptions,
  ) => Promise<Page<ProductSummary>>;
  /** The product with that id, as T10 edits it, or null when there is none */
  get: (id: ProductId, options?: CallOptions) => Promise<Product | null>;
  /** Creates the product, active, and answers it as saved */
  create: (draft: ProductDraft, options?: CallOptions) => Promise<Product>;
  /** Changes the product over the version it was read in */
  update: (
    product: Pick<Product, "id" | "version">,
    draft: ProductDraft,
    options?: CallOptions,
  ) => Promise<Product>;
  /** Puts the product back in new orders (RN02); nothing if already active */
  activate: (id: ProductId, options?: CallOptions) => Promise<void>;
  /** Takes the product out of new orders; it can be activated again */
  deactivate: (id: ProductId, options?: CallOptions) => Promise<void>;
  /**
   * Deletes the product for good, over the version it was read in, only if
   * it was never used (RN17). The confirmation is what the person typed:
   * its SKU.
   */
  delete: (
    product: Pick<Product, "id" | "version">,
    confirmation: string,
    options?: CallOptions,
  ) => Promise<void>;
}>;
