/*
 * Pedimova ops service, version 1.
 *
 * Generated from contracts/ops-service.openapi.json by
 * `npm run api:types`. Do not edit: change the API, update the contract
 * and generate this file again.
 */

export interface CallsModel {
  count: number;
  errorRate: number;
  p95Ms: number | null;
}

export interface CircuitModel {
  calls: number;
  destination:
    | "GATEWAY"
    | "MASTERDATA"
    | "INVENTORY"
    | "ORDERS"
    | "PAYMENTS"
    | "PAYMENT_PROVIDER"
    | "NOTIFICATIONS"
    | "OPS";
  failures: number;
  origin:
    | "GATEWAY"
    | "MASTERDATA"
    | "INVENTORY"
    | "ORDERS"
    | "PAYMENTS"
    | "PAYMENT_PROVIDER"
    | "NOTIFICATIONS"
    | "OPS";
  session: string | null;
  state: "CLOSED" | "HALF_OPEN" | "OPEN" | null;
}

export interface DeadLetterCountModel {
  total: number;
}

export interface DeadLetterModel {
  attempts: number | null;
  diedAt: string | null;
  eventId: string | null;
  key: string;
  labSession: string | null;
  orderNumber: number | null;
  queue: string;
  reason: string | null;
  reserved: boolean;
  service:
    | "MASTERDATA"
    | "INVENTORY"
    | "ORDERS"
    | "PAYMENTS"
    | "NOTIFICATIONS"
    | "OPS";
  traceId: string | null;
  type:
    | "PRODUCT_CREATED"
    | "PRODUCT_UPDATED"
    | "PRODUCT_DELETED"
    | "ORDER_CREATED"
    | "STOCK_RESERVED"
    | "STOCK_REJECTED"
    | "PAYMENT_REQUESTED"
    | "PAYMENT_APPROVED"
    | "PAYMENT_DECLINED"
    | "PAYMENT_EXPIRED"
    | "ORDER_PAID"
    | "ORDER_SHIPPED"
    | "ORDER_DELIVERED"
    | "ORDER_CANCELLED"
    | "REFUND_COMPLETED"
    | null;
}

export interface DeadLettersModel {
  messages: DeadLetterModel[];
  total: number;
}

export interface DeliveryModel {
  attempts: number | null;
  decidedAt: string | null;
  decidedBy: string | null;
  nextTryAt: string | null;
  queue: string;
  reason: string | null;
  service:
    | "MASTERDATA"
    | "INVENTORY"
    | "ORDERS"
    | "PAYMENTS"
    | "NOTIFICATIONS"
    | "OPS";
  status: "WAITING" | "RETRYING" | "PROCESSED" | "DEAD" | "DISCARDED";
  updatedAt: string;
}

export interface EventDetailModel {
  content: Record<string, unknown>;
  deliveries: DeliveryModel[];
  id: string;
  occurredAt: string;
  orderNumber: number | null;
  source:
    | "MASTERDATA"
    | "INVENTORY"
    | "ORDERS"
    | "PAYMENTS"
    | "NOTIFICATIONS"
    | "OPS";
  traceId: string | null;
  type:
    | "PRODUCT_CREATED"
    | "PRODUCT_UPDATED"
    | "PRODUCT_DELETED"
    | "ORDER_CREATED"
    | "STOCK_RESERVED"
    | "STOCK_REJECTED"
    | "PAYMENT_REQUESTED"
    | "PAYMENT_APPROVED"
    | "PAYMENT_DECLINED"
    | "PAYMENT_EXPIRED"
    | "ORDER_PAID"
    | "ORDER_SHIPPED"
    | "ORDER_DELIVERED"
    | "ORDER_CANCELLED"
    | "REFUND_COMPLETED";
}

export interface EventModel {
  deliveries: DeliveryModel[];
  id: string;
  occurredAt: string;
  orderNumber: number | null;
  source:
    | "MASTERDATA"
    | "INVENTORY"
    | "ORDERS"
    | "PAYMENTS"
    | "NOTIFICATIONS"
    | "OPS";
  traceId: string | null;
  type:
    | "PRODUCT_CREATED"
    | "PRODUCT_UPDATED"
    | "PRODUCT_DELETED"
    | "ORDER_CREATED"
    | "STOCK_RESERVED"
    | "STOCK_REJECTED"
    | "PAYMENT_REQUESTED"
    | "PAYMENT_APPROVED"
    | "PAYMENT_DECLINED"
    | "PAYMENT_EXPIRED"
    | "ORDER_PAID"
    | "ORDER_SHIPPED"
    | "ORDER_DELIVERED"
    | "ORDER_CANCELLED"
    | "REFUND_COMPLETED";
}

export interface LabFaultModel {
  fault: "PROVIDER_SLOW" | "PROVIDER_DOWN" | "CARDS_REFUSED" | "MAIL_FAILING";
  until: string;
}

export interface LabModel {
  inUse: number;
  nextPlaceAt: string | null;
  places: number;
  session: LabSessionModel | null;
}

export interface LabSessionModel {
  code: string;
  endsAt: string;
  faults: LabFaultModel[];
  startedAt: string;
  startedBy: string;
}

export interface LabStartModel {
  key: string;
  session: LabSessionModel;
}

export interface MonitoringModel {
  checkedAt: string;
  circuits: CircuitModel[];
  programs: ProgramModel[];
  queues: QueueModel[] | null;
}

export interface PageModelEventModel {
  first: number;
  items: EventModel[];
  last: number;
  page: number;
  pageCount: number;
  total: number;
}

/** An error, in the format of RFC 9457 */
export interface Problem {
  detail?: string;
  instance?: string;
  status: number;
  title: string;
  type?: string;
}

export interface ProgramModel {
  answerMs: number | null;
  calls: CallsModel | null;
  program:
    | "GATEWAY"
    | "MASTERDATA"
    | "INVENTORY"
    | "ORDERS"
    | "PAYMENTS"
    | "PAYMENT_PROVIDER"
    | "NOTIFICATIONS"
    | "OPS";
  status: "UP" | "SLOW" | "DOWN";
}

export interface QueueModel {
  dead: number;
  processing: number;
  queue: string;
  readers: number;
  ready: number;
  retrying: number;
  service:
    | "MASTERDATA"
    | "INVENTORY"
    | "ORDERS"
    | "PAYMENTS"
    | "NOTIFICATIONS"
    | "OPS";
}

/** The routes of the service, with what each one takes and answers. */
export interface OpsPaths {
  "/ops/dead-letters": {
    get: {
      responses: {
        200: DeadLettersModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
  };
  "/ops/dead-letters/count": {
    get: {
      responses: {
        200: DeadLetterCountModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
  };
  "/ops/dead-letters/{queue}/{key}": {
    delete: {
      path: {
        queue: string;
        key: string;
      };
      responses: {
        204: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
  };
  "/ops/dead-letters/{queue}/{key}/redelivery": {
    post: {
      path: {
        queue: string;
        key: string;
      };
      responses: {
        204: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
  };
  "/ops/events": {
    get: {
      query: {
        orderNumber?: number;
        type?:
          | "PRODUCT_CREATED"
          | "PRODUCT_UPDATED"
          | "PRODUCT_DELETED"
          | "ORDER_CREATED"
          | "STOCK_RESERVED"
          | "STOCK_REJECTED"
          | "PAYMENT_REQUESTED"
          | "PAYMENT_APPROVED"
          | "PAYMENT_DECLINED"
          | "PAYMENT_EXPIRED"
          | "ORDER_PAID"
          | "ORDER_SHIPPED"
          | "ORDER_DELIVERED"
          | "ORDER_CANCELLED"
          | "REFUND_COMPLETED";
        status?: "WAITING" | "RETRYING" | "PROCESSED" | "DEAD" | "DISCARDED";
        page?: number;
      };
      responses: {
        200: PageModelEventModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
  };
  "/ops/events/{id}": {
    get: {
      path: {
        id: string;
      };
      responses: {
        200: EventDetailModel;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
  };
  "/ops/lab": {
    get: {
      responses: {
        200: LabModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
  };
  "/ops/lab/session": {
    delete: {
      responses: {
        204: null;
        400: Problem;
        401: Problem;
        403: Problem;
        409: Problem;
        503: Problem;
      };
    };
  };
  "/ops/lab/session/circuit": {
    get: {
      responses: {
        200: CircuitModel;
        400: Problem;
        401: Problem;
        403: Problem;
        409: Problem;
        503: Problem;
      };
    };
  };
  "/ops/lab/session/faults": {
    delete: {
      responses: {
        200: LabSessionModel;
        400: Problem;
        401: Problem;
        403: Problem;
        409: Problem;
        503: Problem;
      };
    };
  };
  "/ops/lab/session/faults/{fault}": {
    put: {
      path: {
        fault:
          "PROVIDER_SLOW" | "PROVIDER_DOWN" | "CARDS_REFUSED" | "MAIL_FAILING";
      };
      responses: {
        200: LabSessionModel;
        400: Problem;
        401: Problem;
        403: Problem;
        409: Problem;
        503: Problem;
      };
    };
    delete: {
      path: {
        fault:
          "PROVIDER_SLOW" | "PROVIDER_DOWN" | "CARDS_REFUSED" | "MAIL_FAILING";
      };
      responses: {
        200: LabSessionModel;
        400: Problem;
        401: Problem;
        403: Problem;
        409: Problem;
        503: Problem;
      };
    };
  };
  "/ops/lab/sessions": {
    post: {
      responses: {
        201: LabStartModel;
        400: Problem;
        401: Problem;
        403: Problem;
        409: Problem;
        503: Problem;
      };
    };
  };
  "/ops/monitoring": {
    get: {
      responses: {
        200: MonitoringModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
  };
}

/** The limits of each field a client sends, as the API checks them. */
export const opsInputRules = {} as const;
