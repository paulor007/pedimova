import { describe, expect, it } from "vitest";

import { generateDemoData } from "../demo/generator";
import { DEMO_SEED } from "../demo/scenario";
import type { Id } from "../domain/ids";
import { adjustStock } from "../domain/inventoryRules";
import type { PlatformData } from "../domain/platformData";
import { valueOrThrow } from "../domain/rule";
import {
  browserPlatformStore,
  createPlatformStore,
  STORED_VERSION,
  type PlatformChange,
} from "./platformStore";
import { memoryRecordStorage, type RecordStorage } from "./recordStorage";

const MORNING = "2026-12-03T10:00:00-03:00";
const NIGHT = "2026-12-03T23:00:00-03:00";
const NEXT_DAY_AT_THREE = "2026-12-04T03:00:00-03:00";

/** A store over memory, with a clock the test moves by hand. */
function setup() {
  const clock = { now: MORNING };
  const storage = memoryRecordStorage();
  const reports: (readonly string[])[] = [];
  const store = createPlatformStore({
    storage,
    now: () => clock.now,
    seed: DEMO_SEED,
    report: (problems) => reports.push(problems),
  });
  return { clock, storage, store, reports };
}

const scenarioAt = (anchor: string) =>
  generateDemoData({ seed: DEMO_SEED, anchor });

const storedIn = (storage: RecordStorage) =>
  storage.update((stored) => ({ result: stored, save: null }));

const put = (storage: RecordStorage, value: unknown) =>
  storage.update(() => ({ result: undefined, save: value }));

/** Joana's entry of 10 detergents, through the stock rules. */
const entryOfTen: PlatformChange<number> = (data) => {
  const detergent = data.products.find((p) => p.sku === "LIM-001");
  const balance = data.balances.find((b) => b.productId === detergent?.id);
  if (balance === undefined) {
    throw new Error("The scenario has no detergent");
  }
  const { balance: next, movement } = valueOrThrow(
    adjustStock({
      balance,
      adjustment: { type: "ENTRY", direction: "IN" },
      quantity: 10,
      reason: "Reposição do fornecedor",
      actor: { kind: "USER", name: "Joana Ribeiro", profile: "STOCK_CLERK" },
      at: MORNING,
      newMovementId: () =>
        "7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a" as Id<"StockMovement">,
    }),
  );
  return {
    data: {
      ...data,
      balances: data.balances.map((b) => (b === balance ? next : b)),
      movements: [...data.movements, movement],
    },
    result: next.physical,
  };
};

describe("createPlatformStore", () => {
  it("creates the scenario on the first visit, anchored at that moment", async () => {
    const { storage, store, reports } = setup();

    expect(await store.read()).toEqual(scenarioAt(MORNING));
    expect(await storedIn(storage)).toEqual({
      version: STORED_VERSION,
      restoredAt: MORNING,
      data: scenarioAt(MORNING),
    });
    expect(reports).toEqual([]);
  });

  it("keeps the same data until the next 3h, then restores them (RN31)", async () => {
    const { clock, store, reports } = setup();
    await store.read();

    clock.now = NIGHT;
    expect(await store.read()).toEqual(scenarioAt(MORNING));

    clock.now = NEXT_DAY_AT_THREE;
    expect(await store.read()).toEqual(scenarioAt(NEXT_DAY_AT_THREE));
    // A restore that was due is not a problem to report.
    expect(reports).toEqual([]);
  });

  it("keeps what a change does, and answers what it returns", async () => {
    const { store } = setup();

    expect(await store.update(entryOfTen)).toBe(66);
    const detergent = (await store.read()).products.find(
      (p) => p.sku === "LIM-001",
    );
    const balance = (await store.read()).balances.find(
      (b) => b.productId === detergent?.id,
    );
    expect(balance?.physical).toBe(66);
  });

  it("refuses a change that breaks the data, and keeps what was there", async () => {
    const { store } = setup();
    const before = await store.read();
    const breaking: PlatformChange<void> = (data) => ({
      data: {
        ...data,
        balances: data.balances.map((b) => ({
          ...b,
          reserved: b.reserved + 1,
        })),
      },
      result: undefined,
    });

    await expect(store.update(breaking)).rejects.toThrow(
      "The change breaks the data: COZ-001: reserved 3, reservations hold 2",
    );
    expect(await store.read()).toEqual(before);
  });

  it("refuses a change that writes an impossible instant", async () => {
    const { store } = setup();
    const before = await store.read();
    const impossible: PlatformChange<void> = (data) => ({
      data: {
        ...data,
        orders: data.orders.map((o, i) =>
          i === 0 ? { ...o, updatedAt: "2026-02-30T10:00:00-03:00" } : o,
        ),
      },
      result: undefined,
    });

    await expect(store.update(impossible)).rejects.toThrow(
      "The change breaks the data: impossible instant: 2026-02-30T10:00:00-03:00",
    );
    expect(await store.read()).toEqual(before);
  });

  it("starts again from the scenario when asked", async () => {
    const { clock, store } = setup();
    await store.update(entryOfTen);

    clock.now = NIGHT;
    expect(await store.restore()).toEqual(scenarioAt(NIGHT));
    expect(await store.read()).toEqual(scenarioAt(NIGHT));
  });
});

describe("a stored record the store cannot use", () => {
  const valid = {
    version: STORED_VERSION,
    restoredAt: MORNING,
    data: scenarioAt(MORNING),
  };
  const withData = (change: (data: PlatformData) => unknown) => ({
    ...valid,
    data: change(valid.data),
  });
  // IndexedDB keeps cycles, which JSON.stringify refuses to write.
  const loop: Record<string, unknown> = { markedAt: MORNING };
  loop.self = loop;
  const firstOrderAt = (createdAt: string) =>
    withData((data) => ({
      ...data,
      orders: data.orders.map((o, i) => (i === 0 ? { ...o, createdAt } : o)),
    }));

  it.each([
    ["an older version", { ...valid, version: 0 }, "version 0 instead of 1"],
    [
      "a broken restore time",
      { ...valid, restoredAt: "ontem" },
      "no valid restore time",
    ],
    [
      "a restore time later than now",
      { ...valid, restoredAt: NIGHT },
      "restored in the future: the clock went back",
    ],
    [
      "a list that is missing",
      withData((data) => ({ ...data, marks: undefined })),
      "list missing: marks",
    ],
    [
      "an impossible instant",
      firstOrderAt("2026-02-30T10:00:00-03:00"),
      "impossible instant: 2026-02-30T10:00:00-03:00",
    ],
    [
      "records the rules cannot read",
      withData((data) => ({ ...data, orders: [{}] })),
      "records the checks cannot read",
    ],
    [
      "a record that refers to itself",
      withData((data) => ({ ...data, marks: [loop] })),
      "records the checks cannot read",
    ],
    [
      "a value JSON cannot write",
      withData((data) => ({
        ...data,
        orders: data.orders.map((o, i) =>
          i === 0 ? { ...o, version: 1n } : o,
        ),
      })),
      "records the checks cannot read",
    ],
  ])(
    "throws away %s, says why and starts again",
    async (_, stored, problem) => {
      const { storage, store, reports } = setup();
      await put(storage, stored);

      expect(await store.read()).toEqual(scenarioAt(MORNING));
      expect(reports).toHaveLength(1);
      expect(reports[0]).toContain(problem);
    },
  );

  it("throws away data that break an invariant", async () => {
    const { storage, store, reports } = setup();
    await put(
      storage,
      withData((data) => ({
        ...data,
        balances: data.balances.map((b, i) =>
          i === 0 ? { ...b, reserved: 3 } : b,
        ),
      })),
    );

    expect(await store.read()).toEqual(scenarioAt(MORNING));
    expect(reports[0]).toContain("COZ-001: reserved 3, reservations hold 2");
  });
});

describe("the stored version", () => {
  /** Every path of keys in the data, such as "orders[].timeline[].kind". */
  function shapeOf(value: unknown, path = ""): string[] {
    if (Array.isArray(value)) {
      return value.flatMap((item) => shapeOf(item, `${path}[]`));
    }
    if (typeof value === "object" && value !== null) {
      return Object.entries(value).flatMap(([key, item]) => [
        `${path}.${key}`,
        ...shapeOf(item, `${path}.${key}`),
      ]);
    }
    return [];
  }

  /** A short signature of a text (FNV-1a), to compare shapes at a glance. */
  function signature(text: string): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
  }

  it("changes together with the shape of the data", () => {
    const shape = [...new Set(shapeOf(scenarioAt(MORNING)))].sort().join("\n");

    // A failure here means the model changed: older records in visitors'
    // browsers no longer fit. Raise STORED_VERSION, then update both values.
    expect([STORED_VERSION, signature(shape)]).toEqual([1, "ec79785b"]);
  });
});

describe("browserPlatformStore", () => {
  it("keeps the data in memory where there is no IndexedDB", async () => {
    // Node has no IndexedDB, as some private windows do not.
    const data = await browserPlatformStore().read();

    expect(data.orders).toHaveLength(9);
  });
});
