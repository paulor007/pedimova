import { afterEach, expect, it, vi } from "vitest";

import { browserServices } from "./platformServices";

afterEach(() => {
  vi.useRealTimers();
});

it("answers the screens after the wait of the demonstration", async () => {
  vi.useFakeTimers();
  // Node has no IndexedDB, so the data stay in memory.
  const { orders } = browserServices();

  const call = orders.list({});
  await vi.advanceTimersByTimeAsync(400);

  expect((await call).total).toBe(9);
});
