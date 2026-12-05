import { afterEach, describe, expect, it, vi } from "vitest";

import { wait } from "./wait";

describe("wait", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // A signal changes nothing about how long the wait lasts.
  it.each([
    ["without a signal", undefined],
    ["with a signal", new AbortController().signal],
  ])("resolves only after the given time, %s", async (_, signal) => {
    vi.useFakeTimers();
    let done = false;

    const waiting = wait(1500, signal).then(() => {
      done = true;
    });

    await vi.advanceTimersByTimeAsync(1499);
    expect(done).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(done).toBe(true);
  });

  it("rejects at once when cancelled, and stops the timer", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const waiting = wait(1500, controller.signal);

    await vi.advanceTimersByTimeAsync(500);
    controller.abort();

    await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not start when the signal was already cancelled", async () => {
    vi.useFakeTimers();
    const reason = new Error("The visitor left the page");

    await expect(wait(1500, AbortSignal.abort(reason))).rejects.toBe(reason);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("lets go of the signal once the time is up", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const removed = vi.spyOn(controller.signal, "removeEventListener");

    const waiting = wait(1500, controller.signal);
    await vi.advanceTimersByTimeAsync(1500);
    await waiting;

    expect(removed).toHaveBeenCalledWith("abort", expect.any(Function));
  });
});
