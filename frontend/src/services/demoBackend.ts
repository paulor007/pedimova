import { wait } from "../lib/wait";
import { ServiceError, type CallOptions } from "./serviceCall";

/** Areas of the platform a screen reads from; each one can fail alone. */
export type ServiceArea =
  | "ORDERS"
  | "CUSTOMERS"
  | "PRODUCTS"
  | "INVENTORY"
  | "PAYMENTS"
  | "NOTIFICATIONS"
  | "EVENTS"
  | "MONITORING"
  | "LAB";

/**
 * How the demonstration answers, in place of the servers of the real
 * platform. Never random: a call always takes the same time, and an area
 * fails only when a test or a developer switches it off.
 */
export type DemoBackend = Readonly<{
  /** Time each answer takes, as a reply over the network would */
  latencyMs: number;
  /** True for an area switched off on purpose, to show its error state */
  isDown: (area: ServiceArea) => boolean;
}>;

/** What the screens get: a short wait, and every area working. */
export const DEFAULT_BACKEND: DemoBackend = {
  latencyMs: 400,
  isDown: () => false,
};

export type DemoCall = CallOptions &
  Readonly<{
    area: ServiceArea;
    /** What the screen shows when the call fails */
    failure: string;
  }>;

/**
 * Answers a call the way a server would: after the wait, and with a
 * ServiceError when the area is down or anything behind it fails.
 *
 * A call cancelled during the wait rejects with the signal's reason and
 * never starts the work, so it reads and saves nothing. Once the work
 * starts, it runs to the end: a cancellation that comes too late does not
 * undo a change already saved.
 */
export async function serve<Result>(
  backend: DemoBackend,
  { area, failure, signal }: DemoCall,
  work: () => Promise<Result>,
): Promise<Result> {
  await wait(backend.latencyMs, signal);
  if (backend.isDown(area)) {
    throw new ServiceError("UNAVAILABLE", failure);
  }
  try {
    return await work();
  } catch (error) {
    // Everything behind the service plays the part of the server: storage
    // that fails, or a mistake in this code, reaches the screen as a server
    // error would, with the cause kept for whoever investigates.
    throw new ServiceError("UNAVAILABLE", failure, { cause: error });
  }
}

/** What a write answers in the demonstration, which only reads (ADR 0002). */
export const WRITES_NEED_THE_API =
  "A demonstração só mostra os dados: gravar exige a API.";

/**
 * A write in the demonstration: it answers after the same wait, and always
 * as an API that is not there. The screens that write use the API; the
 * demonstration only shows them with data in tests and previews.
 */
export function refuseWrite(
  backend: DemoBackend,
  { area, signal }: CallOptions & Readonly<{ area: ServiceArea }>,
): Promise<never> {
  return serve(backend, { area, failure: WRITES_NEED_THE_API, signal }, () =>
    Promise.reject(new Error("The demonstration reads only (ADR 0002)")),
  );
}
