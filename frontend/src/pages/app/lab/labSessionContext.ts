import { createContext, useContext } from "react";

import type { LabSession } from "../../../domain/lab";

export type LabSessionNow = Readonly<{
  /** The open session of the lab of this browser; null when there is none */
  session: LabSession | null;
  /** The browser started one, and the first answer about it is on its way */
  asking: boolean;
}>;

export const LabSessionContext = createContext<LabSessionNow>({
  session: null,
  asking: false,
});

/**
 * The session of the lab, for the screens that mark, or decide, what is of it.
 * It is null too for who may not use the lab, whatever the browser keeps.
 */
export function useLabSession(): LabSession | null {
  return useContext(LabSessionContext).session;
}

/**
 * Whether what a screen says of the session is about to show: it keeps the
 * place, so the rest of the screen does not move when the answer comes.
 */
export function useAskingLabSession(): boolean {
  return useContext(LabSessionContext).asking;
}
