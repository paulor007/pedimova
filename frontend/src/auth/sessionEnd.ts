import type { Location } from "react-router";

/**
 * Goes in the state of every navigation that ends the session on its own:
 * the limit of inactivity, a session ended in another tab, a token the
 * provider refused, or "Sair agora" in the warning. No screen may hold such
 * a navigation to ask something first (ADR 0016).
 */
export const SESSION_END = { sessionEnd: true } as const;

export function isSessionEnd(location: Pick<Location, "state">): boolean {
  const state: unknown = location.state;

  return (
    typeof state === "object" &&
    state !== null &&
    "sessionEnd" in state &&
    state.sessionEnd === true
  );
}
