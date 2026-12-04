import type { IsoDateTime } from "../domain/common";
import { checkInvariants } from "../domain/invariants";
import type { PlatformData } from "../domain/platformData";
import { isRestoreDue } from "../demo/dailyRestore";
import { generateDemoData } from "../demo/generator";
import { DEMO_SEED } from "../demo/scenario";
import { isAtOrAfter, isValidInstant, toInstant } from "../lib/dates";
import {
  indexedDbRecordStorage,
  memoryRecordStorage,
  type RecordStorage,
} from "./recordStorage";

/** Raised whenever the stored shape changes, so older records are restored. */
export const STORED_VERSION = 1;

/** What the browser keeps: the data and when they were last restored (RN31). */
export type StoredPlatform = Readonly<{
  version: typeof STORED_VERSION;
  restoredAt: IsoDateTime;
  data: PlatformData;
}>;

// A record keyed by list makes the compiler name every list, and only them.
const LISTS: Record<keyof PlatformData, true> = {
  customers: true,
  products: true,
  balances: true,
  reservations: true,
  marks: true,
  movements: true,
  orders: true,
  payments: true,
  notifications: true,
};

// How the platform writes every instant (D1).
const INSTANT = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00/g;

/** What the stored record allows. */
export type StoredReading =
  | Readonly<{ kind: "USABLE"; record: StoredPlatform }>
  // Expected: the first visit, or the daily restore of RN31.
  | Readonly<{ kind: "RESTORE" }>
  // Unexpected: worth telling the developer why the data were thrown away.
  | Readonly<{ kind: "INVALID"; problems: readonly string[] }>;

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * What is wrong with data about to be used or saved; empty when coherent.
 * Never throws: the browser keeps whatever was saved, cycles and BigInt
 * included, and a record no check can read must not lock the platform.
 */
function problemsOf(data: PlatformData): readonly string[] {
  try {
    const instants = JSON.stringify(data).match(INSTANT) ?? [];
    return [
      ...instants
        .filter((instant) => !isValidInstant(instant))
        .map((instant) => `impossible instant: ${instant}`),
      ...checkInvariants(data),
    ];
  } catch {
    // Fields the rules need are missing, or JSON cannot write a value.
    return ["records the checks cannot read"];
  }
}

/**
 * Says whether the stored record can be used as it is. The browser keeps
 * what this app saved, but an older version of the app, a clock moved back or
 * a script run in the console can leave something else there.
 */
export function readStoredPlatform(
  stored: unknown,
  now: IsoDateTime,
): StoredReading {
  if (stored === undefined) {
    return { kind: "RESTORE" };
  }
  const invalid = (...problems: string[]): StoredReading => ({
    kind: "INVALID",
    problems,
  });
  if (!isObject(stored) || stored.version !== STORED_VERSION) {
    const version = isObject(stored) ? String(stored.version) : "none";
    return invalid(`version ${version} instead of ${STORED_VERSION}`);
  }
  const { restoredAt, data } = stored;
  if (typeof restoredAt !== "string" || !isValidInstant(restoredAt)) {
    return invalid("no valid restore time");
  }
  if (!isAtOrAfter(now, restoredAt)) {
    return invalid("restored in the future: the clock went back");
  }
  if (isRestoreDue(restoredAt, now)) {
    return { kind: "RESTORE" };
  }
  if (!isObject(data)) {
    return invalid("no data");
  }
  const missing = Object.keys(LISTS).filter(
    (list) => !Array.isArray(data[list]),
  );
  if (missing.length > 0) {
    return invalid(...missing.map((list) => `list missing: ${list}`));
  }

  // Past this point the lists exist; the checks below decide the rest.
  const platform = data as PlatformData;
  const problems = problemsOf(platform);
  if (problems.length > 0) {
    return invalid(...problems);
  }
  return {
    kind: "USABLE",
    record: { version: STORED_VERSION, restoredAt, data: platform },
  };
}

/** Changes the data and says what to answer; the data must stay coherent. */
export type PlatformChange<Result> = (
  data: PlatformData,
) => Readonly<{ data: PlatformData; result: Result }>;

/** Where the platform data live; every service reads and writes through it. */
export type PlatformStore = Readonly<{
  read: () => Promise<PlatformData>;
  update: <Result>(change: PlatformChange<Result>) => Promise<Result>;
  /** Starts again from the scenario, anchored now */
  restore: () => Promise<PlatformData>;
}>;

export type PlatformStoreDeps = Readonly<{
  storage: RecordStorage;
  /** The current moment; tests move it by hand */
  now: () => IsoDateTime;
  seed: number;
  /** Where to tell why a stored record was thrown away */
  report: (problems: readonly string[]) => void;
}>;

export function createPlatformStore({
  storage,
  now,
  seed,
  report,
}: PlatformStoreDeps): PlatformStore {
  /** The scenario of the briefing, anchored at the moment of the restore. */
  function fresh(at: IsoDateTime): StoredPlatform {
    const data = generateDemoData({ seed, anchor: at });
    return { version: STORED_VERSION, restoredAt: at, data };
  }

  /** The stored record when usable; otherwise a fresh one, to be saved. */
  function current(stored: unknown): Readonly<{
    record: StoredPlatform;
    restored: boolean;
  }> {
    const at = now();
    const reading = readStoredPlatform(stored, at);
    if (reading.kind === "USABLE") {
      return { record: reading.record, restored: false };
    }
    if (reading.kind === "INVALID") {
      report(reading.problems);
    }
    return { record: fresh(at), restored: true };
  }

  function read(): Promise<PlatformData> {
    return storage.update((stored) => {
      const { record, restored } = current(stored);
      return { result: record.data, save: restored ? record : null };
    });
  }

  function update<Result>(change: PlatformChange<Result>): Promise<Result> {
    return storage.update((stored) => {
      const { record } = current(stored);
      const { data, result } = change(record.data);
      // Fail here rather than save data the next read would throw away.
      const problems = problemsOf(data);
      if (problems.length > 0) {
        throw new Error(`The change breaks the data: ${problems.join("; ")}`);
      }
      return { result, save: { ...record, data } };
    });
  }

  function restore(): Promise<PlatformData> {
    return storage.update(() => {
      const record = fresh(now());
      return { result: record.data, save: record };
    });
  }

  return { read, update, restore };
}

/** The store of this browser: IndexedDB when there is one, memory otherwise. */
export function browserPlatformStore(): PlatformStore {
  const storage =
    typeof indexedDB === "undefined"
      ? memoryRecordStorage()
      : indexedDbRecordStorage(indexedDB, "pedimova", "platform");
  return createPlatformStore({
    storage,
    now: () => toInstant(Date.now()),
    seed: DEMO_SEED,
    report: (problems) => {
      console.warn(
        "Demonstration data restored. The stored record had:",
        problems,
      );
    },
  });
}
