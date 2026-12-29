/*
 * Pedimova payment service, version 1.
 *
 * Generated from contracts/payment-service.openapi.json by
 * `npm run api:types`. Do not edit: change the API, update the contract
 * and generate this file again.
 */

export interface ChargeModel {
  cardLastDigits: string | null;
  expiresAt: string | null;
  pixCode: string | null;
  providerChargeId: string;
}

export interface ConfirmationModel {
  outcome: "PROCESSED" | "DUPLICATE_IGNORED" | "LATE_REFUNDED";
  providerTransactionId: string;
  receivedAt: string;
  result: "APPROVED" | "DECLINED";
}

/** A field of a request that a rule refused */
export interface FieldProblem {
  /** The rule that refused the field, such as NotNull, Size, Max, Enum or Type */
  code: string;
  /** What the rule asks, in English, for developers; never the value sent */
  detail: string;
  /** JSON Pointer (RFC 6901) to the field, such as #/amountCents */
  pointer: string;
}

export interface PageModelPaymentSummaryModel {
  first: number;
  items: PaymentSummaryModel[];
  last: number;
  page: number;
  pageCount: number;
  total: number;
}

export interface PaymentModel {
  amountCents: number;
  attempts: ProviderAttemptModel[];
  charge: ChargeModel | null;
  confirmations: ConfirmationModel[];
  createdAt: string;
  declineReason: "REFUSED" | "PROVIDER_UNAVAILABLE" | null;
  id: string;
  labSession: string | null;
  method: "PIX" | "CARD";
  nextAttemptAt: string | null;
  orderId: string;
  orderNumber: number;
  refund: RefundModel | null;
  shortId: string;
  status:
    | "AWAITING_PROVIDER"
    | "AWAITING_PAYMENT"
    | "APPROVED"
    | "DECLINED"
    | "EXPIRED"
    | "CANCELLED"
    | "REFUNDED";
  updatedAt: string;
}

export interface PaymentSummaryModel {
  amountCents: number;
  createdAt: string;
  expiresAt: string | null;
  id: string;
  labSession: string | null;
  method: "PIX" | "CARD";
  orderNumber: number;
  shortId: string;
  status:
    | "AWAITING_PROVIDER"
    | "AWAITING_PAYMENT"
    | "APPROVED"
    | "DECLINED"
    | "EXPIRED"
    | "CANCELLED"
    | "REFUNDED";
  updatedAt: string;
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

export interface ProviderAttemptModel {
  at: string;
  outcome:
    "CREATED" | "APPROVED" | "DECLINED" | "TIMED_OUT" | "FAILED" | "NOT_SENT";
  responseTimeMs: number | null;
}

export interface RefundModel {
  at: string;
  late: boolean;
}

/** The routes of the service, with what each one takes and answers. */
export interface PaymentPaths {
  "/payments": {
    get: {
      query: {
        status?: (
          | "AWAITING_PROVIDER"
          | "AWAITING_PAYMENT"
          | "APPROVED"
          | "DECLINED"
          | "EXPIRED"
          | "CANCELLED"
          | "REFUNDED"
        )[];
        method?: ("PIX" | "CARD")[];
        createdFrom?: string;
        createdBefore?: string;
        lab?: boolean;
        labSession?: string;
        sortColumn?: "CREATED_AT" | "AMOUNT" | "EXPIRES_AT";
        direction?: "ASC" | "DESC";
        page?: number;
      };
      responses: {
        200: PageModelPaymentSummaryModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
  };
  "/payments/orders/{orderNumber}": {
    get: {
      path: {
        orderNumber: number;
      };
      responses: {
        200: PaymentModel;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
  };
  "/payments/{id}": {
    get: {
      path: {
        id: string;
      };
      responses: {
        200: PaymentModel;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
  };
  "/payments/{id}/simulated-confirmation": {
    post: {
      path: {
        id: string;
      };
      responses: {
        202: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        503: Problem;
      };
    };
  };
  "/payments/{id}/simulated-payment": {
    post: {
      path: {
        id: string;
      };
      responses: {
        202: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        503: Problem;
      };
    };
  };
  "/payments/{id}/simulated-refusal": {
    post: {
      path: {
        id: string;
      };
      responses: {
        202: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        503: Problem;
      };
    };
  };
}

/** The limits of each field a client sends, as the API checks them. */
export const paymentInputRules = {} as const;
