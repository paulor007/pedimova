import { vi } from "vitest";

import type { LabSession } from "../../../domain/lab";
import type { Circuit } from "../../../domain/monitoring";
import type { LabService } from "../../../services/labService";
import { ServiceError } from "../../../services/serviceCall";
import { circuitOf } from "../monitoring/fakeMonitoring";

/*
 * For the tests of the screens: a lab kept in memory behind the contract, with
 * the session of this browser and the places that others took.
 */

export const LAB_CODE = "lab-7f3kq2mzab4cdefg";
export const ANOTHER_LAB_CODE = "lab-k2p9wxyzab4cdefg";

const inMinutes = (minutes: number) =>
  new Date(Date.now() + minutes * 60_000).toISOString();

export function labSessionOf(changes: Partial<LabSession> = {}): LabSession {
  return {
    code: LAB_CODE,
    startedAt: "2026-12-29T17:22:00Z",
    startedBy: "Marina Duarte",
    endsAt: inMinutes(30),
    faults: [],
    ...changes,
  };
}

export function labApi({
  session = null,
  others = 1,
}: { session?: LabSession | null; others?: number } = {}) {
  const PLACES = 5;
  const listeners = new Set<() => void>();
  let own = session;
  let circuit: Circuit = circuitOf({ session: LAB_CODE, calls: 0 });

  function change(next: LabSession | null) {
    own = next;
    listeners.forEach((listener) => listener());
  }

  function changeFaults(
    faults: (now: LabSession["faults"]) => LabSession["faults"],
  ): LabSession {
    if (own === null) {
      throw new ServiceError(
        "LAB_ENDED",
        "A sessão de laboratório deste navegador terminou. Inicie outra para continuar.",
      );
    }
    own = { ...own, faults: faults(own.faults) };
    return own;
  }

  const service = {
    started: vi.fn<LabService["started"]>(() => own !== null),
    subscribe: vi.fn<LabService["subscribe"]>((listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
    now: vi.fn<LabService["now"]>(async () => {
      const inUse = others + (own === null ? 0 : 1);
      return {
        session: own,
        inUse,
        places: PLACES,
        nextPlaceAt: inUse >= PLACES ? "2026-12-29T17:52:00Z" : null,
      };
    }),
    start: vi.fn<LabService["start"]>(async () => {
      if (others >= PLACES) {
        throw new ServiceError(
          "LAB_FULL",
          "Todas as vagas do laboratório estão ocupadas. Tente de novo em instantes.",
        );
      }
      const started = labSessionOf();
      change(started);
      return started;
    }),
    end: vi.fn<LabService["end"]>(async () => change(null)),
    turnOn: vi.fn<LabService["turnOn"]>(async (fault) =>
      changeFaults((now) => [
        ...now.filter((active) => active.fault !== fault),
        { fault, until: inMinutes(10) },
      ]),
    ),
    turnOff: vi.fn<LabService["turnOff"]>(async (fault) =>
      changeFaults((now) => now.filter((active) => active.fault !== fault)),
    ),
    restore: vi.fn<LabService["restore"]>(async () => changeFaults(() => [])),
    circuit: vi.fn<LabService["circuit"]>(async () => circuit),
  } satisfies LabService;

  return {
    service,
    /** The session ends by itself, or another tab starts one */
    change,
    /** Others come and go */
    take: (places: number) => (others = places),
    moveCircuit: (changes: Partial<Circuit>) =>
      (circuit = { ...circuit, ...changes }),
  };
}
