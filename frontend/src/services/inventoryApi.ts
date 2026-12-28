/*
 * Pedimova inventory service, version 1.
 *
 * Generated from contracts/inventory-service.openapi.json by
 * `npm run api:types`. Do not edit: change the API, update the contract
 * and generate this file again.
 */

export interface AdjustmentInput {
  direction: "IN" | "OUT";
  productId: string;
  quantity: number;
  reason: string;
  type: "ENTRY" | "LOSS" | "COUNT_CORRECTION";
}

export interface BalanceModel {
  active: boolean;
  alert: "NORMAL" | "BELOW_MINIMUM" | "OUT_OF_STOCK";
  available: number;
  minimum: number;
  name: string;
  physical: number;
  productId: string;
  reserved: number;
  sku: string;
}

/** A field of a request that a rule refused */
export interface FieldProblem {
  /** The rule that refused the field, such as NotNull, Size, Max, Enum or Type */
  code: string;
  /** What the rule asks, in English, for developers; never the value sent */
  detail: string;
  /** JSON Pointer (RFC 6901) to the field, such as #/quantity */
  pointer: string;
}

export interface MovementModel {
  accountName: string | null;
  at: string;
  availableAfter: number;
  direction: "IN" | "OUT" | null;
  id: string;
  kind: "ADJUSTMENT" | "RESERVATION" | "RELEASE" | "DEDUCTION";
  orderId: string | null;
  orderNumber: number | null;
  product: MovementProductModel;
  quantity: number;
  reason: string | null;
  type: "ENTRY" | "LOSS" | "COUNT_CORRECTION" | null;
}

export interface MovementProductModel {
  id: string;
  name: string;
  sku: string;
}

export interface PageModelBalanceModel {
  first: number;
  items: BalanceModel[];
  last: number;
  page: number;
  pageCount: number;
  total: number;
}

export interface PageModelMovementModel {
  first: number;
  items: MovementModel[];
  last: number;
  page: number;
  pageCount: number;
  total: number;
}

/** An error, in the format of RFC 9457 */
export interface Problem {
  detail?: string;
  /** Each field out of its rules; only in errors about fields */
  errors?: FieldProblem[];
  instance?: string;
  status: number;
  title: string;
  type?: string;
}

/** The routes of the service, with what each one takes and answers. */
export interface InventoryPaths {
  "/stock/adjustments": {
    post: {
      header: {
        /** A UUID made for this adjustment and sent again when asking again for the same one: the answer is then the movement already recorded */
        "Idempotency-Key": string;
      };
      body: AdjustmentInput;
      responses: {
        201: MovementModel;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        422: Problem;
        503: Problem;
      };
    };
  };
  "/stock/balances": {
    get: {
      query: {
        search?: string;
        belowMinimum?: boolean;
        productId?: string[];
        sortColumn?: "SKU" | "AVAILABLE";
        direction?: "ASC" | "DESC";
        page?: number;
      };
      responses: {
        200: PageModelBalanceModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
  };
  "/stock/balances/{productId}": {
    get: {
      path: {
        productId: string;
      };
      responses: {
        200: BalanceModel;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
  };
  "/stock/movements": {
    get: {
      query: {
        productId?: string;
        direction?: "ASC" | "DESC";
        page?: number;
      };
      responses: {
        200: PageModelMovementModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
  };
}

/** The limits of each field a client sends, as the API checks them. */
export const inventoryInputRules = {
  AdjustmentInput: {
    direction: { required: true },
    productId: { required: true },
    quantity: { required: true, minimum: 1, maximum: 1000000 },
    reason: { required: true, minLength: 1, maxLength: 200 },
    type: { required: true },
  },
} as const;
