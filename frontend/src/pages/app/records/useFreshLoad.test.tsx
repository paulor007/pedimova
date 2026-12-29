import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useFreshLoad } from "./useFreshLoad";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const passTime = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("a part of the panel", () => {
  it("is read again every fifteen seconds, also after a failure", async () => {
    let reads = 0;
    const load = vi.fn(async () => {
      reads += 1;
      if (reads === 2) throw new Error("not now");
      return reads;
    });
    const { result } = await renderHook(() => useFreshLoad("part", load));
    await passTime(0);
    expect(result.current).toMatchObject({ value: 1, error: undefined });

    await passTime(14_999);
    expect(load).toHaveBeenCalledTimes(1);
    await passTime(1);
    expect(result.current).toMatchObject({
      value: 1,
      error: new Error("not now"),
    });

    await passTime(15_000);
    expect(result.current).toMatchObject({ value: 3, error: undefined });
  });

  it("is not read while nobody can see it", async () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const load = vi.fn(async () => 1);
    await renderHook(() => useFreshLoad("part", load));
    await passTime(60_000);
    expect(load).toHaveBeenCalledTimes(1);

    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("gives up its reads when the screen closes", async () => {
    const signals: AbortSignal[] = [];
    const load = (signal: AbortSignal) => {
      signals.push(signal);
      return Promise.resolve(1);
    };
    const { unmount } = await renderHook(() => useFreshLoad("part", load));
    await passTime(0);
    await unmount();
    await passTime(60_000);

    expect(signals).toHaveLength(1);
    expect(signals[0].aborted).toBe(true);
  });
});
