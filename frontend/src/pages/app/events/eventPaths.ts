import type { EventId } from "../../../domain/ids";

export const EVENTS_PATH = "/app/eventos";

export const eventPath = (id: EventId) => `${EVENTS_PATH}/${id}`;

/** T14 with the events of one order. */
export const eventsOfOrderPath = (orderNumber: number) =>
  `${EVENTS_PATH}?pedido=${orderNumber}`;

/** How long the trail shows the same answer: an event is a matter of seconds. */
export const EVENTS_PAUSE_MS = 5_000;
