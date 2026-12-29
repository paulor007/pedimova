import { vi } from "vitest";

import type { Delivery } from "../../../domain/event";
import type { EventId } from "../../../domain/ids";
import { paginate } from "../../../lib/pagination";
import type {
  DeadMessage,
  EventRecord,
  EventService,
} from "../../../services/eventService";
import { ServiceError } from "../../../services/serviceCall";

/*
 * For the tests of the screens: the trail and the dead letter queues, behind
 * the contract. The test plays the services with put() and fail().
 */

export const eventId = (n: number) =>
  `0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f${String(n).padStart(4, "0")}` as EventId;

export function deliveryOf(changes: Partial<Delivery> = {}): Delivery {
  return {
    queue: "notifications.orders",
    service: "NOTIFICATIONS",
    status: "PROCESSED",
    attempts: null,
    nextTryAt: null,
    reason: null,
    updatedAt: "2026-12-29T14:30:02Z",
    decidedBy: null,
    decidedAt: null,
    ...changes,
  };
}

export function eventOf(
  n: number,
  changes: Partial<EventRecord> = {},
): EventRecord {
  return {
    id: eventId(n),
    type: "ORDER_PAID",
    source: "ORDERS",
    orderNumber: 1042,
    occurredAt: `2026-12-29T14:30:${String(n % 60).padStart(2, "0")}Z`,
    traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
    deliveries: [deliveryOf()],
    content: {
      type: "order.paid",
      order: { number: 1042, customer: "[omitido]" },
    },
    ...changes,
  };
}

export function deadOf(
  n: number,
  changes: Partial<DeadMessage> = {},
): DeadMessage {
  return {
    queue: "notifications.orders",
    key: eventId(n),
    service: "NOTIFICATIONS",
    eventId: eventId(n),
    type: "ORDER_SHIPPED",
    orderNumber: 1039,
    diedAt: "2026-12-29T14:12:00Z",
    reason: "NotificationGivenUpException",
    attempts: 5,
    traceId: null,
    labSession: null,
    reserved: false,
    ...changes,
  };
}

export function eventsApi(
  initial: readonly EventRecord[] = [],
  failed: readonly DeadMessage[] = [],
) {
  const trail = new Map(initial.map((event) => [event.id, event]));
  const dead = new Map(failed.map((message) => [message.key, message]));

  const takeOut = async ({ key }: Pick<DeadMessage, "queue" | "key">) => {
    if (!dead.delete(key)) {
      throw new ServiceError(
        "NOT_FOUND",
        "Esta mensagem não está mais na DLQ: ela já foi reprocessada ou descartada.",
      );
    }
  };

  const service = {
    list: vi.fn<EventService["list"]>(async (query) =>
      paginate(
        [...trail.values()]
          .filter(
            ({ orderNumber, type, deliveries }) =>
              (query.orderNumber ?? orderNumber) === orderNumber &&
              (query.type ?? type) === type &&
              (query.status === undefined ||
                deliveries.some(({ status }) => status === query.status)),
          )
          .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
        query.page ?? 1,
        20,
      ),
    ),
    get: vi.fn<EventService["get"]>(async (id) => trail.get(id) ?? null),
    deadMessages: vi.fn<EventService["deadMessages"]>(async () => ({
      messages: [...dead.values()],
      total: dead.size,
    })),
    countDeadMessages: vi.fn<EventService["countDeadMessages"]>(
      async () => dead.size,
    ),
    sendBack: vi.fn<EventService["sendBack"]>(takeOut),
    discard: vi.fn<EventService["discard"]>(takeOut),
  } satisfies EventService;

  return {
    service,
    /** Another event, or news of one */
    put: (event: EventRecord) => trail.set(event.id, event),
    fail: (message: DeadMessage) => dead.set(message.key, message),
    /** Someone else decided about it */
    decide: (key: string) => dead.delete(key),
  };
}
