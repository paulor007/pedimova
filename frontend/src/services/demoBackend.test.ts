import { afterEach, describe, expect, it, vi } from "vitest";

import { wait } from "../lib/wait";
import { serve, type DemoBackend } from "./demoBackend";
import { ServiceError } from "./serviceCall";

const WORKING: DemoBackend = { latencyMs: 400, isDown: () => false };
const FAILURE = "Não foi possível carregar os pedidos agora.";

/** Work that records each run, so a test can prove it never ran. */
const answering = () => vi.fn(() => Promise.resolve("answer"));

describe("serve", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("answers after the wait, like a reply over the network", async () => {
    vi.useFakeTimers();
    const work = answering();
    let answer: string | undefined;

    const call = serve(WORKING, { area: "ORDERS", failure: FAILURE }, work);
    void call.then((value) => {
      answer = value;
    });
    await vi.advanceTimersByTimeAsync(399);
    expect(work).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toBe("answer");
  });

  it("gives up during the wait without doing the work", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const work = answering();

    const call = serve(
      WORKING,
      { area: "ORDERS", failure: FAILURE, signal: controller.signal },
      work,
    );
    const outcome = expect(call).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(200);
    controller.abort();
    // Past the time of the answer: a call that ignored the signal would run.
    await vi.advanceTimersByTimeAsync(400);

    await outcome;
    expect(work).not.toHaveBeenCalled();
  });

  it("finishes the work once it starts, even if cancelled then", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    // Work that takes 100 ms, as saving to IndexedDB could.
    const work = () => wait(100).then(() => "saved");

    const call = serve(
      WORKING,
      { area: "ORDERS", failure: FAILURE, signal: controller.signal },
      work,
    );
    await vi.advanceTimersByTimeAsync(450);
    controller.abort();
    await vi.advanceTimersByTimeAsync(100);

    // What was saved stays saved, so the caller hears that it was.
    await expect(call).resolves.toBe("saved");
  });

  it("says the area is unavailable when it is switched off", async () => {
    const down: DemoBackend = { latencyMs: 0, isDown: (a) => a === "ORDERS" };
    const work = answering();

    const call = serve(down, { area: "ORDERS", failure: FAILURE }, work);

    await expect(call).rejects.toThrow(ServiceError);
    await expect(call).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: FAILURE,
    });
    expect(work).not.toHaveBeenCalled();
  });

  it("turns any failure behind it into the same error, keeping the cause", async () => {
    const broken = new Error("IndexedDB could not be opened");
    const call = serve(
      { ...WORKING, latencyMs: 0 },
      { area: "ORDERS", failure: FAILURE },
      () => Promise.reject(broken),
    );

    await expect(call).rejects.toMatchObject({
      name: "ServiceError",
      kind: "UNAVAILABLE",
      message: FAILURE,
      cause: broken,
    });
  });
});
