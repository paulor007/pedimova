/*
 * Pedimova order service, version 1.
 *
 * Generated from contracts/order-service.openapi.json by
 * `npm run api:types`. Do not edit: change the API, update the contract
 * and generate this file again.
 */

export interface CancellationInput {
  reason: string;
}

export interface CustomerOrdersModel {
  customerId: string;
  orders: number;
}

/** A field of a request that a rule refused */
export interface FieldProblem {
  /** The rule that refused the field, such as NotNull, Size, Max, Enum or Type */
  code: string;
  /** What the rule asks, in English, for developers; never the value sent */
  detail: string;
  /** JSON Pointer (RFC 6901) to the field, such as #/items/0/quantity */
  pointer: string;
}

export interface OrderChangeModel {
  accountName: string | null;
  accountProfile: "ADMIN" | "ATTENDANT" | "STOCK_CLERK" | "FINANCE" | null;
  area: "ORDERS" | "INVENTORY" | "PAYMENTS" | null;
  at: string;
  note: string | null;
  status:
    | "PENDING"
    | "AWAITING_PAYMENT"
    | "PAID"
    | "PICKING"
    | "SHIPPED"
    | "DELIVERED"
    | "CANCELLED";
}

export interface OrderCustomerModel {
  id: string;
  name: string;
}

export interface OrderIndicatorsModel {
  averageTicketCents: number | null;
  byStatus: StatusCountModel[];
  createdOrders: number;
  paidCents: number;
  paidOrders: number;
}

export interface OrderInput {
  cardToken?: string | null;
  customerId: string;
  items: OrderItemInput[];
  paymentMethod: "PIX" | "CARD";
}

export interface OrderItemInput {
  productId: string;
  quantity: number;
}

export interface OrderItemModel {
  productId: string;
  productName: string;
  quantity: number;
  sku: string;
  unitPriceCents: number;
}

export interface OrderModel {
  cancellationReason:
    | "INSUFFICIENT_STOCK"
    | "PAYMENT_DECLINED"
    | "PAYMENT_EXPIRED"
    | "PROVIDER_UNAVAILABLE"
    | "USER_REQUEST"
    | null;
  createdAt: string;
  customer: OrderCustomerModel;
  history: OrderChangeModel[];
  id: string;
  itemCount: number;
  items: OrderItemModel[];
  labSession: string | null;
  number: number;
  paymentMethod: "PIX" | "CARD";
  refund: OrderRefundModel | null;
  status:
    | "PENDING"
    | "AWAITING_PAYMENT"
    | "PAID"
    | "PICKING"
    | "SHIPPED"
    | "DELIVERED"
    | "CANCELLED";
  totalCents: number;
  trackingCode: string | null;
  updatedAt: string;
}

export interface OrderRefundModel {
  amountCents: number;
  at: string;
  late: boolean;
}

export interface OrderSummaryModel {
  createdAt: string;
  customer: OrderCustomerModel;
  id: string;
  itemCount: number;
  labSession: string | null;
  number: number;
  paymentMethod: "PIX" | "CARD";
  status:
    | "PENDING"
    | "AWAITING_PAYMENT"
    | "PAID"
    | "PICKING"
    | "SHIPPED"
    | "DELIVERED"
    | "CANCELLED";
  totalCents: number;
}

export interface PageModelOrderSummaryModel {
  first: number;
  items: OrderSummaryModel[];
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
  /** The products an order cannot have; only in products-unavailable */
  productIds?: string[];
  status: number;
  title: string;
  type?: string;
}

export interface ShipmentInput {
  trackingCode?: string | null;
}

export interface StatusCountModel {
  orders: number;
  status:
    | "PENDING"
    | "AWAITING_PAYMENT"
    | "PAID"
    | "PICKING"
    | "SHIPPED"
    | "DELIVERED"
    | "CANCELLED";
}

/** The routes of the service, with what each one takes and answers. */
export interface OrderPaths {
  "/orders": {
    get: {
      query: {
        search?: string;
        status?: (
          | "PENDING"
          | "AWAITING_PAYMENT"
          | "PAID"
          | "PICKING"
          | "SHIPPED"
          | "DELIVERED"
          | "CANCELLED"
        )[];
        customerId?: string;
        createdFrom?: string;
        createdBefore?: string;
        lab?: boolean;
        labSession?: string;
        sortColumn?: "CREATED_AT" | "TOTAL";
        direction?: "ASC" | "DESC";
        page?: number;
      };
      responses: {
        200: PageModelOrderSummaryModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
    post: {
      header: {
        /** A UUID made for this order and sent again when asking again for the same one: the answer is then the order already created, as it is now */
        "Idempotency-Key": string;
      };
      body: OrderInput;
      responses: {
        201: OrderModel;
        400: Problem;
        401: Problem;
        403: Problem;
        422: Problem;
        503: Problem;
      };
    };
  };
  "/orders/customers": {
    get: {
      query: {
        customerId: string[];
      };
      responses: {
        200: CustomerOrdersModel[];
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
  };
  "/orders/indicators": {
    get: {
      query: {
        customerId?: string;
        createdFrom?: string;
        createdBefore?: string;
      };
      responses: {
        200: OrderIndicatorsModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
  };
  "/orders/{number}": {
    get: {
      path: {
        number: number;
      };
      header: {
        /** The ETag of a read already made; the same version answers 304, without the body */
        "If-None-Match"?: string;
      };
      responses: {
        200: OrderModel;
        304: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
  };
  "/orders/{number}/cancellation": {
    post: {
      path: {
        number: number;
      };
      header: {
        /** The ETag of the read the change starts from, exactly as it came */
        "If-Match": string;
      };
      body: CancellationInput;
      responses: {
        200: OrderModel;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        412: Problem;
        428: Problem;
        503: Problem;
      };
    };
  };
  "/orders/{number}/delivery": {
    post: {
      path: {
        number: number;
      };
      header: {
        /** The ETag of the read the change starts from, exactly as it came */
        "If-Match": string;
      };
      responses: {
        200: OrderModel;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        412: Problem;
        428: Problem;
        503: Problem;
      };
    };
  };
  "/orders/{number}/picking": {
    post: {
      path: {
        number: number;
      };
      header: {
        /** The ETag of the read the change starts from, exactly as it came */
        "If-Match": string;
      };
      responses: {
        200: OrderModel;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        412: Problem;
        428: Problem;
        503: Problem;
      };
    };
  };
  "/orders/{number}/shipment": {
    post: {
      path: {
        number: number;
      };
      header: {
        /** The ETag of the read the change starts from, exactly as it came */
        "If-Match": string;
      };
      body: ShipmentInput;
      responses: {
        200: OrderModel;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        412: Problem;
        428: Problem;
        503: Problem;
      };
    };
  };
}

/** The limits of each field a client sends, as the API checks them. */
export const orderInputRules = {
  CancellationInput: {
    reason: { required: true, minLength: 1, maxLength: 200 },
  },
  OrderInput: {
    cardToken: {
      required: false,
      minLength: 1,
      maxLength: 100,
      pattern: "\\S+",
    },
    customerId: { required: true },
    items: { required: true, minItems: 1, maxItems: 50 },
    paymentMethod: { required: true },
  },
  OrderItemInput: {
    productId: { required: true },
    quantity: { required: true, minimum: 1, maximum: 1000000 },
  },
  ShipmentInput: {
    trackingCode: { required: false, maxLength: 40, pattern: "[A-Za-z0-9-]+" },
  },
} as const;
