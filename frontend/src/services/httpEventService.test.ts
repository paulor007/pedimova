import { describe, expect, it } from "vitest";

import type { EventId } from "../domain/ids";
import { fakeApi, problem } from "./fakeApi";
import { httpEventService } from "./httpEventService";
import type { DeadLetterModel, EventDetailModel } from "./opsApi";

const ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0a01" as EventId;

const EVENT: EventDetailModel = {
  id: ID,
  type: "ORDER_PAID",
  source: "ORDERS",
  orderNumber: 1042,
  occurredAt: "2026-12-29T14:30:01Z",
  traceId: null,
  deliveries: [],
  content: { type: "order.paid" },
};

const DEAD: DeadLetterModel = {
  queue: "notifications.orders",
  key: ID,
  service: "NOTIFICATIONS",
  eventId: ID,
  type: "ORDER_PAID",
  orderNumber: 1042,
  diedAt: "2026-12-29T14:32:00Z",
  reason: "NotificationGivenUpException",
  attempts: 5,
  traceId: null,
};

describe("the trail over HTTP", () => {
  it("is asked with the filters of the screen", async () => {
    const page = {
      items: [EVENT],
      page: 2,
      pageCount: 2,
      first: 21,
      last: 21,
      total: 21,
    };
    const api = fakeApi(() => ({ status: 200, body: page }));

    expect(
      await httpEventService(api.client).list({
        orderNumber: 1042,
        type: "ORDER_PAID",
        status: "DEAD",
        page: 2,
      }),
    ).toEqual(page);
    expect(api.requests[0]).toMatchObject({
      method: "GET",
      path: "/ops/events",
      query: {
        orderNumber: "1042",
        type: "ORDER_PAID",
        status: "DEAD",
        page: "2",
      },
    });
  });

  it("answers an event, or that there is none", async () => {
    const found = fakeApi(() => ({ status: 200, body: EVENT }));
    expect(await httpEventService(found.client).get(ID)).toEqual(EVENT);
    expect(found.requests[0]).toMatchObject({ path: `/ops/events/${ID}` });

    const missing = fakeApi(() => problem(404));
    expect(await httpEventService(missing.client).get(ID)).toBeNull();
  });

  it("shows and counts the messages that failed", async () => {
    const list = { messages: [DEAD], total: 1 };
    const api = fakeApi(({ path }) => ({
      status: 200,
      body: path.endsWith("/count") ? { total: 1 } : list,
    }));
    const events = httpEventService(api.client);

    expect(await events.deadMessages()).toEqual(list);
    expect(await events.countDeadMessages()).toBe(1);
  });

  it("sends back and discards the message of an address", async () => {
    const api = fakeApi(() => ({ status: 204 }));
    const events = httpEventService(api.client);

    await events.sendBack(DEAD);
    await events.discard({ queue: "orders.stock", key: "a/b?c" });

    expect(api.requests).toMatchObject([
      {
        method: "POST",
        path: `/ops/dead-letters/notifications.orders/${ID}/redelivery`,
      },
      { method: "DELETE", path: "/ops/dead-letters/orders.stock/a%2Fb%3Fc" },
    ]);
  });

  it("says that the message is safe when RabbitMQ does not answer", async () => {
    const events = httpEventService(fakeApi(() => problem(503)).client);

    await expect(events.sendBack(DEAD)).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message:
        "Não foi possível reprocessar agora. A mensagem continua na DLQ.",
    });
    await expect(events.discard(DEAD)).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível descartar agora. A mensagem continua na DLQ.",
    });
  });

  it("says that someone already decided", async () => {
    const events = httpEventService(fakeApi(() => problem(404)).client);

    await expect(events.discard(DEAD)).rejects.toMatchObject({
      kind: "NOT_FOUND",
      message:
        "Esta mensagem não está mais na DLQ: ela já foi reprocessada ou descartada.",
    });
  });
});
