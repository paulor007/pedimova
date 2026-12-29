import type { Lab, LabFault, LabSession } from "../domain/lab";
import type { Circuit } from "../domain/monitoring";
import type { CallOptions } from "./serviceCall";

/**
 * The lab (RF30), always for the session of this browser. A change rejects with
 * LAB_ENDED when the session is over, and to start one, with LAB_FULL when every
 * place is taken.
 */
export type LabService = Readonly<{
  /** Whether this browser started a session; only the lab knows if it is open */
  started: () => boolean;
  /** Tells when that changes, in this tab or in another one */
  subscribe: (listener: () => void) => () => void;
  now: (options?: CallOptions) => Promise<Lab>;
  start: (options?: CallOptions) => Promise<LabSession>;
  /** What it broke is mended, and its orders stay */
  end: (options?: CallOptions) => Promise<void>;
  turnOn: (fault: LabFault, options?: CallOptions) => Promise<LabSession>;
  turnOff: (fault: LabFault, options?: CallOptions) => Promise<LabSession>;
  /** Every fault off, at once (RN30) */
  restore: (options?: CallOptions) => Promise<LabSession>;
  /** The circuit breaker of the payments of the session (RN28) */
  circuit: (options?: CallOptions) => Promise<Circuit>;
}>;
