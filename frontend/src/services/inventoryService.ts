import type { IsoDateTime } from "../domain/common";
import type { ProductId, StockMovementId } from "../domain/ids";
import { inventoryInputRules } from "./inventoryApi";
import type {
  StockAdjustment,
  StockAlert,
  StockMovement,
} from "../domain/inventory";
import type { Page } from "../lib/pagination";
import type { CallOptions, ListQuery } from "./serviceCall";

export const BALANCE_SORT_COLUMNS = ["sku", "available"] as const;

export type BalanceSortColumn = (typeof BALANCE_SORT_COLUMNS)[number];

/** What the balances tab asks for (RF08). An empty query lists all, by SKU. */
export type BalanceQuery = ListQuery<BalanceSortColumn> &
  Readonly<{
    /** Part of the name or of the SKU */
    search?: string;
    /** Only the products that need stock: below the minimum or out of it */
    belowMinimum?: boolean;
    /** Only these products, up to a page of them; none means all */
    productIds?: readonly ProductId[];
  }>;

/** A line of the balances tab of T11. */
export type StockRow = Readonly<{
  productId: ProductId;
  sku: string;
  name: string;
  active: boolean;
  physical: number;
  reserved: number;
  available: number;
  minimum: number;
  alert: StockAlert;
}>;

/** The movements tab sorts only by the moment of each movement. */
export type MovementQuery = ListQuery<"at"> &
  Readonly<{
    /** The movements of one product (RF10); none means every product */
    productId?: ProductId;
  }>;

/** What caused a movement: an order, which T11 links to, or a person. */
export type MovementOrigin =
  | Readonly<{ kind: "ORDER"; number: number }>
  | Readonly<{ kind: "USER"; name: string }>;

/** A line of the movements tab of T11 (RF10). */
export type MovementRow = Readonly<{
  id: StockMovementId;
  at: IsoDateTime;
  product: Readonly<{ id: ProductId; sku: string; name: string }>;
  kind: StockMovement["kind"];
  /** Entry, loss or count correction; null for the movements of an order */
  adjustment: StockAdjustment | null;
  quantity: number;
  availableAfter: number;
  /** Why it was made (RN09); null for the movements of an order */
  reason: string | null;
  origin: MovementOrigin;
}>;

/** What the person fills in to adjust the stock of a product (RF09). */
export type AdjustmentDraft = Readonly<{
  /**
   * A UUID made for this adjustment, and kept while the person tries again:
   * an attempt that was recorded, but whose answer never came, is not
   * recorded a second time.
   */
  key: string;
  productId: ProductId;
  adjustment: StockAdjustment;
  quantity: number;
  reason: string;
}>;

/** The limits of the fields of an adjustment, as the API checks them. */
export const ADJUSTMENT_FIELD_RULES = inventoryInputRules.AdjustmentInput;

/** The stock as the screens see it. */
export type InventoryService = Readonly<{
  balances: (
    query: BalanceQuery,
    options?: CallOptions,
  ) => Promise<Page<StockRow>>;
  /**
   * The balance of one product, or null when the stock does not know it: the
   * product does not exist, or was saved a moment ago.
   */
  balance: (id: ProductId, options?: CallOptions) => Promise<StockRow | null>;
  /** Newest first, unless the query asks otherwise */
  movements: (
    query: MovementQuery,
    options?: CallOptions,
  ) => Promise<Page<MovementRow>>;
  /** Changes the units of a product (RN09) and answers the movement made */
  adjust: (
    draft: AdjustmentDraft,
    options?: CallOptions,
  ) => Promise<MovementRow>;
}>;
