import { expect, it } from "vitest";

import { fakeApi, problem } from "./fakeApi";
import { httpMonitoringService } from "./httpMonitoringService";
import type { MonitoringModel } from "./opsApi";

const HEALTH: MonitoringModel = {
  checkedAt: "2026-12-29T14:30:01Z",
  programs: [
    { program: "ORDERS", status: "DOWN", answerMs: null, calls: null },
  ],
  circuits: [
    {
      origin: "ORDERS",
      destination: "MASTERDATA",
      session: null,
      state: null,
      calls: 0,
      failures: 0,
    },
  ],
  queues: null,
};

it("brings how the platform is", async () => {
  const api = fakeApi(() => ({ status: 200, body: HEALTH }));

  expect(await httpMonitoringService(api.client).now()).toEqual(HEALTH);
  expect(api.requests[0]).toMatchObject({
    method: "GET",
    path: "/ops/monitoring",
  });
});

it("says that the platform could not be asked", async () => {
  const api = fakeApi(() => problem(503));

  await expect(httpMonitoringService(api.client).now()).rejects.toMatchObject({
    kind: "UNAVAILABLE",
    message: "Não foi possível consultar a plataforma agora.",
  });
});
