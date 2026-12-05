import type { IsoDateTime } from "../domain/common";
import type { ProductId, StockMovementId } from "../domain/ids";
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
  origin: MovementOrigin;
}>;

/** The stock as the screens see it; the backend will keep this contract. */
export type InventoryService = Readonly<{
  balances: (
    query: BalanceQuery,
    options?: CallOptions,
  ) => Promise<Page<StockRow>>;
  /** Newest first, unless the query asks otherwise */
  movements: (
    query: MovementQuery,
    options?: CallOptions,
  ) => Promise<Page<MovementRow>>;
}>;
