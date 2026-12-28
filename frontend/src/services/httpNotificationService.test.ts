import { describe, expect, it } from "vitest";

import { fakeApi, problem } from "./fakeApi";
import { httpNotificationService } from "./httpNotificationService";
import type { NotificationModel } from "./notificationApi";

const MODEL: NotificationModel = {
  id: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0a01",
  kind: "ORDER_PAID",
  status: "RETRYING",
  attempts: 2,
  nextTryAt: "2026-12-28T14:31:00Z",
  createdAt: "2026-12-28T14:30:01Z",
  updatedAt: "2026-12-28T14:30:30Z",
};

describe("the e-mails over HTTP", () => {
  it("are asked by the number of the order", async () => {
    const api = fakeApi(() => ({ status: 200, body: [MODEL] }));

    expect(await httpNotificationService(api.client).ofOrder(1042)).toEqual([
      MODEL,
    ]);
    expect(api.requests[0]).toMatchObject({
      method: "GET",
      path: "/notifications/orders/1042",
    });
  });

  it("say in Portuguese that they could not be read", async () => {
    const api = fakeApi(() => problem(503));

    await expect(
      httpNotificationService(api.client).ofOrder(1042),
    ).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível carregar as notificações agora.",
    });
  });
});
