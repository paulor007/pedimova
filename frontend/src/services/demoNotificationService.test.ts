import { expect, it } from "vitest";

import { browserPlatformStore } from "../storage/platformStore";
import { demoNotificationService } from "./demoNotificationService";

const NO_WAIT = { latencyMs: 0, isDown: () => false };

// Node has no IndexedDB, so the data stay in memory.
const service = () => demoNotificationService(browserPlatformStore(), NO_WAIT);

it("brings the e-mails of the order asked for, and of no other", async () => {
  const mails = await service().ofOrder(1040);

  expect(mails.map(({ kind }) => kind)).toEqual([
    "ORDER_PAID",
    "ORDER_CANCELLED",
  ]);
  // The address of the customer is in no answer.
  expect(JSON.stringify(mails)).not.toContain("@");
});

it("has nothing for a new order, nor for a number no order has", async () => {
  expect(await service().ofOrder(1045)).toEqual([]);
  expect(await service().ofOrder(999)).toEqual([]);
});

it("fails alone when its area is down", async () => {
  await expect(
    demoNotificationService(browserPlatformStore(), {
      latencyMs: 0,
      isDown: (area) => area === "NOTIFICATIONS",
    }).ofOrder(1040),
  ).rejects.toMatchObject({ kind: "UNAVAILABLE" });
});
