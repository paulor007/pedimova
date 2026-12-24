import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { SEARCH_PAUSE_MS, useSearchBox } from "./useSearchBox";

/*
 * The clock belongs to the test: how fast a browser types, or how busy the
 * machine is, does not decide the result. The screens test the search with
 * the whole word, and this file tests the pause between the letters.
 */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

async function openBox() {
  const write = vi.fn<(text: string) => void>();
  const { result, act } = await renderHook(() => useSearchBox("", write));

  return {
    write,
    /** Types the letters one by one, with this time after each of them. */
    async type(word: string, pauseMs: number) {
      for (const letter of word) {
        await act(() => result.current.setText(result.current.text + letter));
        await act(() => vi.advanceTimersByTimeAsync(pauseMs));
      }
    },
    passTime: (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms)),
  };
}

describe("the search box of a list", () => {
  it("asks once for a word typed letter by letter, at the pause", async () => {
    const { write, type, passTime } = await openBox();

    await type("gramp", SEARCH_PAUSE_MS - 1);
    expect(write).not.toHaveBeenCalled();

    await passTime(1);
    expect(write).toHaveBeenCalledExactlyOnceWith("gramp");
  });

  it("asks again when the person goes on after a pause", async () => {
    const { write, type } = await openBox();

    await type("gr", 100);
    await type("a", SEARCH_PAUSE_MS);
    await type("m", SEARCH_PAUSE_MS);

    expect(write.mock.calls).toEqual([["gra"], ["gram"]]);
  });
});
