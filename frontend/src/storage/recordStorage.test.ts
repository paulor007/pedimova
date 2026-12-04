import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";

import {
  indexedDbRecordStorage,
  memoryRecordStorage,
  type RecordStorage,
} from "./recordStorage";

/** A database of its own for each call: tests never share stored records. */
function indexedDb(): RecordStorage {
  return indexedDbRecordStorage(new IDBFactory(), "pedimova-test", "record");
}

const read = (storage: RecordStorage) =>
  storage.update((stored) => ({ result: stored, save: null }));

const write = (storage: RecordStorage, value: unknown) =>
  storage.update(() => ({ result: undefined, save: value }));

/** Adds one to the stored count, reading and writing in the same change. */
const addOne = (storage: RecordStorage) =>
  storage.update((stored) => ({
    result: undefined,
    save: (typeof stored === "number" ? stored : 0) + 1,
  }));

// Both kinds keep the same promises, so they run the same tests.
describe.each([
  ["in memory", memoryRecordStorage],
  ["in IndexedDB", indexedDb],
])("a record kept %s", (_, create) => {
  it("starts empty and keeps what a change saves", async () => {
    const storage = create();

    expect(await read(storage)).toBeUndefined();
    await write(storage, { count: 1 });
    expect(await read(storage)).toEqual({ count: 1 });
  });

  it("keeps a copy, never the object it was given", async () => {
    const storage = create();
    const value = { count: 1 };

    await write(storage, value);
    value.count = 2;

    expect(await read(storage)).toEqual({ count: 1 });
  });

  it("hands each change a copy, never the record it keeps", async () => {
    const storage = create();
    await write(storage, { count: 1 });

    const first = (await read(storage)) as { count: number };
    first.count = 2;

    expect(await read(storage)).toEqual({ count: 1 });
  });

  it("saves nothing when a change fails, and passes the error on", async () => {
    const storage = create();
    await write(storage, { count: 1 });
    const failure = new Error("the change refused");

    await expect(
      storage.update(() => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(await read(storage)).toEqual({ count: 1 });
  });

  it("runs changes one at a time, so none is lost", async () => {
    const storage = create();

    await Promise.all(Array.from({ length: 50 }, () => addOne(storage)));

    expect(await read(storage)).toBe(50);
  });
});

describe("a record kept in IndexedDB", () => {
  it("loses no change made by two tabs at the same time", async () => {
    // One browser, two tabs: two connections to the same database.
    const browser = new IDBFactory();
    const tabs = [1, 2].map(() =>
      indexedDbRecordStorage(browser, "pedimova-test", "record"),
    );

    await Promise.all(
      Array.from({ length: 100 }, (_, i) => addOne(tabs[i % 2])),
    );

    expect(await read(tabs[0])).toBe(100);
  });
});
