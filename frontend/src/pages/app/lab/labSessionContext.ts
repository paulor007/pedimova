import { createContext, useContext } from "react";

import type { LabSession } from "../../../domain/lab";

/** The open session of the lab of this browser; null when there is none. */
export const LabSessionContext = createContext<LabSession | null>(null);

/**
 * The session of the lab, for the screens that mark, or decide, what is of it.
 * It is null too for who may not use the lab, whatever the browser keeps.
 */
export function useLabSession(): LabSession | null {
  return useContext(LabSessionContext);
}
