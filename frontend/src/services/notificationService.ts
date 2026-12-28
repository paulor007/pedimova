import type { IsoDateTime } from "../domain/common";
import type { NotificationId } from "../domain/ids";
import type {
  NotificationKind,
  NotificationStatus,
} from "../domain/notification";
import type { CallOptions } from "./serviceCall";

/**
 * An e-mail to the customer of an order, sent or attempted (RF25). It does
 * not say to which address.
 */
export type NotificationRecord = Readonly<{
  id: NotificationId;
  kind: NotificationKind;
  status: NotificationStatus;
  attempts: number;
  /** When the next attempt is due; null when there is none */
  nextTryAt: IsoDateTime | null;
  createdAt: IsoDateTime;
  /** The last attempt */
  updatedAt: IsoDateTime;
}>;

/** The e-mails to the customers. Nobody sends one: they follow the orders. */
export type NotificationService = Readonly<{
  /** The e-mails of an order, in the order they were first attempted */
  ofOrder: (
    orderNumber: number,
    options?: CallOptions,
  ) => Promise<readonly NotificationRecord[]>;
}>;
