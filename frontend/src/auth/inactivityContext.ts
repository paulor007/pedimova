import { createContext, useContext, useSyncExternalStore } from "react";

import type { InactivityState, InactivityTracker } from "./inactivity";

/** The count of inactivity of the page; tests that need none give none. */
export const InactivityContext = createContext<InactivityTracker | null>(null);

const ACTIVE: InactivityState = { phase: "active" };
const noSubscription = () => () => {};

/** The state of the count, kept up to date, and the choice to stay. */
export function useInactivity(): {
  state: InactivityState;
  stay: () => void;
} {
  const tracker = useContext(InactivityContext);
  const state = useSyncExternalStore(
    tracker?.subscribe ?? noSubscription,
    () => tracker?.state() ?? ACTIVE,
  );

  return { state, stay: () => tracker?.stay() };
}
