/*
 * Pedimova notification service, version 1.
 *
 * Generated from contracts/notification-service.openapi.json by
 * `npm run api:types`. Do not edit: change the API, update the contract
 * and generate this file again.
 */

export interface NotificationModel {
  attempts: number;
  createdAt: string;
  id: string;
  kind: "ORDER_PAID" | "ORDER_SHIPPED" | "ORDER_DELIVERED" | "ORDER_CANCELLED";
  nextTryAt: string | null;
  status: "RETRYING" | "SENT" | "FAILED";
  updatedAt: string;
}

/** An error, in the format of RFC 9457 */
export interface Problem {
  detail?: string;
  instance?: string;
  status: number;
  title: string;
  type?: string;
}

/** The routes of the service, with what each one takes and answers. */
export interface NotificationPaths {
  "/notifications/orders/{orderNumber}": {
    get: {
      path: {
        orderNumber: number;
      };
      responses: {
        200: NotificationModel[];
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
  };
}

/** The limits of each field a client sends, as the API checks them. */
export const notificationInputRules = {} as const;
