import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  IDLE_LIMIT_MS,
  inactivityTracker,
  LAST_INTERACTION_KEY,
  WARNING_BEFORE_MS,
  type InactivityTracker,
} from "./inactivity";

/*
 * The count of inactivity with a clock of the test: vi.useFakeTimers moves
 * Date.now and the timers together, and vi.setSystemTime moves only the
 * clock, as when the computer sleeps and no timer runs.
 */

const MINUTE = 60_000;

/** The localStorage that the tabs of one browser share. */
function sharedStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}

type Tab = {
  window: EventTarget;
  document: EventTarget & { visibilityState: DocumentVisibilityState };
  tracker: InactivityTracker;
};

const trackers: InactivityTracker[] = [];

/** A tab of the browser, with its own window and the storage of all. */
function openTab(storage: ReturnType<typeof sharedStorage>): Tab {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    visibilityState: "visible" as DocumentVisibilityState,
  });
  const tracker = inactivityTracker({ window, document, storage });
  trackers.push(tracker);
  return { window, document, tracker };
}

/** What the browser does in the other tabs when one writes to the storage. */
function storageChanged(tab: Tab) {
  tab.window.dispatchEvent(
    Object.assign(new Event("storage"), { key: LAST_INTERACTION_KEY }),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-22T14:00:00-03:00") });
});

afterEach(() => {
  for (const tracker of trackers.splice(0)) {
    tracker.stop();
  }
  vi.useRealTimers();
});

describe("the count of inactivity", () => {
  it("warns two minutes before the end and ends at 30 minutes", () => {
    const { tracker } = openTab(sharedStorage());
    tracker.restart();
    const endsAt = Date.now() + IDLE_LIMIT_MS;

    vi.advanceTimersByTime(IDLE_LIMIT_MS - WARNING_BEFORE_MS - 1);
    expect(tracker.state()).toEqual({ phase: "active" });

    vi.advanceTimersByTime(1);
    expect(tracker.state()).toEqual({ phase: "warning", endsAt });

    vi.advanceTimersByTime(WARNING_BEFORE_MS);
    expect(tracker.state()).toEqual({ phase: "ended" });
    expect(tracker.isOver()).toBe(true);
  });

  it("starts again at each interaction of the person", () => {
    const tab = openTab(sharedStorage());
    tab.tracker.restart();

    vi.advanceTimersByTime(20 * MINUTE);
    tab.window.dispatchEvent(new Event("keydown"));
    vi.advanceTimersByTime(27 * MINUTE);

    expect(tab.tracker.state()).toEqual({ phase: "active" });
  });

  it("counts the return to the tab, but not a tab that goes hidden", () => {
    const storage = sharedStorage();
    const tab = openTab(storage);
    tab.tracker.restart();
    storage.setItem.mockClear();

    vi.advanceTimersByTime(10 * MINUTE);
    tab.document.visibilityState = "hidden";
    tab.document.dispatchEvent(new Event("visibilitychange"));
    expect(storage.setItem).not.toHaveBeenCalled();

    tab.document.visibilityState = "visible";
    tab.document.dispatchEvent(new Event("visibilitychange"));
    expect(storage.setItem).toHaveBeenCalledOnce();
  });

  it("lets only the choice to stay count while the warning shows", () => {
    const tab = openTab(sharedStorage());
    tab.tracker.restart();
    vi.advanceTimersByTime(IDLE_LIMIT_MS - WARNING_BEFORE_MS);

    tab.window.dispatchEvent(new Event("pointermove"));
    expect(tab.tracker.state().phase).toBe("warning");

    tab.tracker.stay();
    expect(tab.tracker.state()).toEqual({ phase: "active" });
  });

  // The computer sleeps: no timer runs, and the clock jumps on waking.
  it("ends at the first interaction after waking past the limit", () => {
    const storage = sharedStorage();
    const tab = openTab(storage);
    tab.tracker.restart();
    storage.setItem.mockClear();

    vi.setSystemTime(Date.now() + 40 * MINUTE);
    tab.window.dispatchEvent(new Event("focus"));

    expect(tab.tracker.state()).toEqual({ phase: "ended" });
    expect(storage.setItem).not.toHaveBeenCalled();

    // Nothing brings it back but a new session.
    tab.tracker.stay();
    expect(tab.tracker.isOver()).toBe(true);
  });

  it("is the same in every tab of the browser", () => {
    const storage = sharedStorage();
    const first = openTab(storage);
    const second = openTab(storage);
    first.tracker.restart();

    vi.advanceTimersByTime(IDLE_LIMIT_MS - WARNING_BEFORE_MS);
    expect(first.tracker.state().phase).toBe("warning");
    expect(second.tracker.state().phase).toBe("warning");

    // The person stays in the second tab; the first one hears it.
    second.tracker.stay();
    storageChanged(first);

    expect(first.tracker.state()).toEqual({ phase: "active" });
    expect(second.tracker.state()).toEqual({ phase: "active" });
  });

  it("comes back in a tab where it ended when another one signs in", () => {
    const storage = sharedStorage();
    const first = openTab(storage);
    const second = openTab(storage);
    first.tracker.restart();
    vi.advanceTimersByTime(IDLE_LIMIT_MS);
    expect(first.tracker.isOver()).toBe(true);

    second.tracker.restart();
    storageChanged(first);

    expect(first.tracker.state()).toEqual({ phase: "active" });
  });

  // A reload or a new tab after the limit finds the old moment kept.
  it("is over at once in a page that opens after the limit", () => {
    const storage = sharedStorage();
    storage.setItem(LAST_INTERACTION_KEY, String(Date.now() - 31 * MINUTE));

    expect(openTab(storage).tracker.isOver()).toBe(true);
  });

  // After leaving by choice, the next visit is not taken for inactivity.
  it("forgets the moment when the person leaves by choice", () => {
    const storage = sharedStorage();
    const { tracker } = openTab(storage);
    tracker.restart();
    vi.advanceTimersByTime(5 * MINUTE);
    tracker.forget();

    vi.setSystemTime(Date.now() + 2 * 60 * MINUTE);

    expect(storage.getItem(LAST_INTERACTION_KEY)).toBeNull();
    expect(openTab(storage).tracker.isOver()).toBe(false);
  });

  it("starts when the page opens, if no moment was kept", () => {
    const { tracker } = openTab(sharedStorage());

    vi.advanceTimersByTime(IDLE_LIMIT_MS - 1);
    expect(tracker.isOver()).toBe(false);
  });

  it("does not trust a moment in the future", () => {
    const storage = sharedStorage();
    storage.setItem(LAST_INTERACTION_KEY, String(Date.now() + 60 * MINUTE));
    const { tracker } = openTab(storage);

    vi.advanceTimersByTime(IDLE_LIMIT_MS);
    expect(tracker.isOver()).toBe(true);
  });

  // The clocks of two tabs may differ by a few milliseconds.
  it("accepts the moment of another tab a little ahead of its clock", () => {
    const storage = sharedStorage();
    const tab = openTab(storage);
    tab.tracker.restart();
    vi.advanceTimersByTime(IDLE_LIMIT_MS - WARNING_BEFORE_MS);
    expect(tab.tracker.state().phase).toBe("warning");

    storage.setItem(LAST_INTERACTION_KEY, String(Date.now() + 50));
    storageChanged(tab);

    expect(tab.tracker.state()).toEqual({ phase: "active" });
  });

  it("writes to the storage at most once a second", () => {
    const storage = sharedStorage();
    const tab = openTab(storage);

    for (let step = 0; step < 10; step++) {
      tab.window.dispatchEvent(new Event("pointermove"));
      vi.advanceTimersByTime(90);
    }

    expect(storage.setItem).toHaveBeenCalledOnce();
  });

  it("tells each change of state, once", () => {
    const { tracker } = openTab(sharedStorage());
    const listener = vi.fn();
    tracker.subscribe(listener);
    tracker.restart();

    vi.advanceTimersByTime(IDLE_LIMIT_MS);

    expect(listener).toHaveBeenCalledTimes(2);
    expect(tracker.state()).toEqual({ phase: "ended" });
  });

  it("stops listening when stopped", () => {
    const storage = sharedStorage();
    const tab = openTab(storage);
    tab.tracker.stop();
    storage.setItem.mockClear();

    tab.window.dispatchEvent(new Event("keydown"));

    expect(storage.setItem).not.toHaveBeenCalled();
  });
});
