import type { IsoDateTime } from "../domain/common";
import type {
  Delivery,
  DeliveryStatus,
  EventType,
  PlatformService,
} from "../domain/event";
import type { EventId } from "../domain/ids";
import type { Page } from "../lib/pagination";
import type { CallOptions } from "./serviceCall";

/** An event of the trail, and how it stands in each service (RF27). */
export type EventSummary = Readonly<{
  id: EventId;
  type: EventType;
  source: PlatformService;
  /** Null for the news of the products, which are of no order */
  orderNumber: number | null;
  occurredAt: IsoDateTime;
  /** What Jaeger knows it by; null when it was not traced */
  traceId: string | null;
  deliveries: readonly Delivery[];
}>;

/** Its content comes without the data of the customer. */
export type EventRecord = EventSummary & Readonly<{ content: unknown }>;

/** A message in a dead letter queue, without its content (RF28). */
export type DeadMessage = Readonly<{
  queue: string;
  /** What tells it from the others of its queue */
  key: string;
  /** The service that gave it up */
  service: PlatformService;
  /** Its event in the trail; null when the trail does not have it */
  eventId: EventId | null;
  type: EventType | null;
  orderNumber: number | null;
  diedAt: IsoDateTime | null;
  reason: string | null;
  attempts: number | null;
  traceId: string | null;
  /** The session of the lab of its order; null for the others (RN27) */
  labSession: string | null;
  /** That session is open, and only its own browser decides (RN30) */
  reserved: boolean;
}>;

/** The first ones of each queue, and how many there are in all. */
export type DeadMessages = Readonly<{
  messages: readonly DeadMessage[];
  total: number;
}>;

export type EventQuery = Readonly<{
  orderNumber?: number;
  type?: EventType;
  /** Events that stand like this in at least one service */
  status?: DeliveryStatus;
  page?: number;
}>;

/** The trail of the events, and what to do with the messages that failed. */
export type EventService = Readonly<{
  /** The last to happen first */
  list: (
    query: EventQuery,
    options?: CallOptions,
  ) => Promise<Page<EventSummary>>;
  /** Null when there is no such event */
  get: (id: EventId, options?: CallOptions) => Promise<EventRecord | null>;
  deadMessages: (options?: CallOptions) => Promise<DeadMessages>;
  countDeadMessages: (options?: CallOptions) => Promise<number>;
  /** Back to the queue of its service, which tries again */
  sendBack: (
    message: Pick<DeadMessage, "queue" | "key">,
    options?: CallOptions,
  ) => Promise<void>;
  /** Out of the queue for good; the trail keeps who did it */
  discard: (
    message: Pick<DeadMessage, "queue" | "key">,
    options?: CallOptions,
  ) => Promise<void>;
}>;
