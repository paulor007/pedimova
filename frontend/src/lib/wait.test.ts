import { afterEach, describe, expect, it, vi } from "vitest";

import { wait } from "./wait";

describe("wait", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves only after the given time", async () => {
    vi.useFakeTimers();
    let done = false;

    const waiting = wait(1500).then(() => {
      done = true;
    });

    await vi.advanceTimersByTimeAsync(1499);
    expect(done).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(done).toBe(true);
  });
});
