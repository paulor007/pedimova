/*
 * How long the person has been away from the platform, counted together by
 * all the tabs of this browser (ADR 0015):
 *
 * - the pointer, the keyboard, the wheel and the return to the tab count as
 *   interaction; timers, renewals and calls to the APIs do not;
 * - two minutes before the limit a warning shows, and while it shows only
 *   the explicit choice to stay counts;
 * - at the limit the count ends, and an interaction that comes later, as
 *   when the computer wakes up, does not bring it back: only a new sign-in
 *   does.
 *
 * The moment of the last interaction lives in localStorage, so every tab
 * sees the same one. It is not a secret: a script able to change it could
 * already use the session itself.
 */

/** Time without interaction after which the session ends. */
export const IDLE_LIMIT_MS = 30 * 60_000;

/** How long before the end the warning shows. */
export const WARNING_BEFORE_MS = 2 * 60_000;

/** Where the tabs of this browser keep the moment of the last interaction. */
export const LAST_INTERACTION_KEY = "pedimova.ultimaInteracao";

/** Writes to the storage at most this often while the person interacts. */
const WRITE_EVERY_MS = 1_000;

/**
 * How far ahead of this tab the moment written by another one may be: the
 * clocks of two tabs can differ by a few milliseconds, as after a small
 * adjustment of the clock of the computer.
 */
const CLOCK_TOLERANCE_MS = 5_000;

/** What counts as the person using the page. */
const INTERACTIONS = [
  "pointerdown",
  "pointermove",
  "keydown",
  "wheel",
  "focus",
] as const;

export type InactivityState =
  | Readonly<{ phase: "active" }>
  | Readonly<{ phase: "warning"; endsAt: number }>
  | Readonly<{ phase: "ended" }>;

export type InactivityTracker = Readonly<{
  /** The state now; the same object until it changes. */
  state(): InactivityState;
  /** Calls the listener at each change of state. */
  subscribe(listener: () => void): () => void;
  /** Whether the time without interaction, in any tab, reached the limit. */
  isOver(): boolean;
  /** The person chose to stay: it counts even while the warning shows. */
  stay(): void;
  /** A new session: the count starts again from now. */
  restart(): void;
  /**
   * The person left by choice: the next session counts from its own start,
   * and the access page does not blame the lack of use for an old moment.
   */
  forget(): void;
  /** Stops listening, as when the page goes away. */
  stop(): void;
}>;

/** What the count needs from the browser, so that tests can give their own. */
export type InactivityEnvironment = Readonly<{
  window: EventTarget;
  document: EventTarget &
    Readonly<{ visibilityState: DocumentVisibilityState }>;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  now?: () => number;
}>;

const ACTIVE: InactivityState = { phase: "active" };
const ENDED: InactivityState = { phase: "ended" };

export function inactivityTracker(
  environment: InactivityEnvironment,
): InactivityTracker {
  const { storage } = environment;
  const win = environment.window;
  const doc = environment.document;
  const now = environment.now ?? Date.now;
  const listeners = new Set<() => void>();

  let state = ACTIVE;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastWritten = 0;
  // A page that finds no moment kept starts the count when it loads.
  let lastHere = stored() === null ? now() : 0;

  /**
   * The moment kept by the tabs. One further in the future than the
   * tolerance is ignored: brought back to now, it would look recent forever.
   */
  function stored(): number | null {
    const value = Number(storage.getItem(LAST_INTERACTION_KEY));
    return Number.isFinite(value) &&
      value > 0 &&
      value <= now() + CLOCK_TOLERANCE_MS
      ? value
      : null;
  }

  function lastInteraction(): number {
    return Math.max(lastHere, stored() ?? 0);
  }

  function change(next: InactivityState) {
    const same =
      next.phase === state.phase &&
      (next.phase !== "warning" ||
        (state.phase === "warning" && next.endsAt === state.endsAt));

    if (same) {
      return;
    }

    state = next;
    for (const listener of listeners) {
      listener();
    }
  }

  /** The state from the clock and the last interaction of any tab. */
  function evaluate() {
    clearTimeout(timer);

    const at = now();
    const endsAt = lastInteraction() + IDLE_LIMIT_MS;
    const warnsAt = endsAt - WARNING_BEFORE_MS;

    if (at >= endsAt) {
      // Nothing to wait for: only a new interaction kept by another tab,
      // as at a new sign-in, changes the state again.
      change(ENDED);
      return;
    }

    change(at >= warnsAt ? { phase: "warning", endsAt } : ACTIVE);
    timer = setTimeout(evaluate, (at >= warnsAt ? endsAt : warnsAt) - at);
  }

  function record(force: boolean) {
    const at = now();
    lastHere = at;

    if (force || at - lastWritten >= WRITE_EVERY_MS) {
      storage.setItem(LAST_INTERACTION_KEY, String(at));
      lastWritten = at;
    }
  }

  function onInteraction(event: Event) {
    if (
      event.type === "visibilitychange" &&
      doc.visibilityState !== "visible"
    ) {
      return;
    }

    // During the warning, and after the end, the pointer and the keyboard
    // do not count: only the choice to stay does.
    if (state.phase !== "active") {
      evaluate();
      return;
    }

    // The time that passed comes first: after the computer wakes up, the
    // first interaction may already be past the limit.
    if (now() >= lastInteraction() + IDLE_LIMIT_MS) {
      evaluate();
      return;
    }

    record(false);
  }

  function onStorage(event: Event) {
    if ((event as StorageEvent).key === LAST_INTERACTION_KEY) {
      evaluate();
    }
  }

  function isOver() {
    evaluate();
    return state.phase === "ended";
  }

  const options = { capture: true, passive: true };
  for (const type of INTERACTIONS) {
    win.addEventListener(type, onInteraction, options);
  }
  doc.addEventListener("visibilitychange", onInteraction, options);
  win.addEventListener("storage", onStorage);
  evaluate();

  return {
    state: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    isOver,

    stay() {
      if (!isOver()) {
        record(true);
        evaluate();
      }
    },

    restart() {
      record(true);
      evaluate();
    },

    forget() {
      storage.removeItem(LAST_INTERACTION_KEY);
    },

    stop() {
      clearTimeout(timer);
      for (const type of INTERACTIONS) {
        win.removeEventListener(type, onInteraction, options);
      }
      doc.removeEventListener("visibilitychange", onInteraction, options);
      win.removeEventListener("storage", onStorage);
      listeners.clear();
    },
  };
}
