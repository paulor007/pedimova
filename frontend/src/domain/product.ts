import type { IsoDateTime } from "./common";
import type { ProductId } from "./ids";

/** Fixed list of categories in version 1. */
export type ProductCategory = "KITCHEN" | "OFFICE" | "CLEANING" | "APPLIANCES";

export const PRODUCT_CATEGORY: Record<ProductCategory, { label: string }> = {
  KITCHEN: { label: "Cozinha" },
  OFFICE: { label: "Escritório" },
  CLEANING: { label: "Limpeza" },
  APPLIANCES: { label: "Eletroportáteis" },
};

/** Every category, in display order. */
export const PRODUCT_CATEGORIES = Object.keys(
  PRODUCT_CATEGORY,
) as ProductCategory[];

/** An item of the catalog (RF06, RF07). */
export type Product = Readonly<{
  id: ProductId;
  /** Unique code that people use, such as "COZ-001" */
  sku: string;
  name: string;
  description: string;
  category: ProductCategory;
  /** Current price; orders keep the price of the moment they were made (RN03) */
  priceCents: number;
  /** Below this available quantity the stock shows an alert (RF08) */
  minimumStock: number;
  /** Only active products enter new orders (RN02) */
  active: boolean;
  /**
   * An order or a stock movement already used it, even if it was cancelled
   * later: from then on it is deactivated, never deleted (RN17)
   */
  inUse: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  version: number;
}>;
