import { vi } from "vitest";

import {
  PLATFORM_PROGRAM,
  type Circuit,
  type PlatformHealth,
  type PlatformProgram,
  type ProgramHealth,
  type QueueLoad,
} from "../../../domain/monitoring";
import type { MonitoringService } from "../../../services/monitoringService";

/*
 * For the tests of the screens: a platform where all is well, except for what
 * the test changes.
 */

export function programOf(
  program: PlatformProgram,
  changes: Partial<ProgramHealth> = {},
): ProgramHealth {
  return {
    program,
    status: "UP",
    answerMs: 12,
    calls: { count: 120, errorRate: 0, p95Ms: 47 },
    ...changes,
  };
}

export function circuitOf(changes: Partial<Circuit> = {}): Circuit {
  return {
    origin: "PAYMENTS",
    destination: "PAYMENT_PROVIDER",
    session: null,
    state: "CLOSED",
    calls: 10,
    failures: 0,
    ...changes,
  };
}

export function queueOf(changes: Partial<QueueLoad> = {}): QueueLoad {
  return {
    queue: "notifications.orders",
    service: "NOTIFICATIONS",
    ready: 0,
    processing: 0,
    retrying: 0,
    dead: 0,
    readers: 1,
    ...changes,
  };
}

const PROGRAMS = Object.keys(PLATFORM_PROGRAM) as PlatformProgram[];

export function healthOf({
  programs = [],
  ...changes
}: Partial<PlatformHealth> = {}): PlatformHealth {
  return {
    // The ones the test gives, and the others well.
    programs: PROGRAMS.map(
      (name) =>
        programs.find(({ program }) => program === name) ?? programOf(name),
    ),
    circuits: [
      circuitOf({ origin: "ORDERS", destination: "MASTERDATA", calls: 4 }),
      circuitOf(),
    ],
    queues: [queueOf({ queue: "orders.stock", service: "ORDERS" }), queueOf()],
    ...changes,
  };
}

export function monitoringApi(health: PlatformHealth = healthOf()) {
  return { now: vi.fn<MonitoringService["now"]>(async () => health) };
}
