import { IDBFactory } from "fake-indexeddb";
import { describe } from "vitest";

import { indexedDbRecordStorage, memoryRecordStorage } from "./recordStorage";
import {
  keepsTheContract,
  losesNothingBetweenTabs,
} from "./recordStorageContract";

describe("a record kept in memory", () => {
  keepsTheContract(memoryRecordStorage);
});

// fake-indexeddb imitates in Node the IndexedDB of the browsers; the same
// tests run against the real one in recordStorage.browser.test.ts.
describe("a record kept in fake-indexeddb", () => {
  keepsTheContract(() =>
    indexedDbRecordStorage(new IDBFactory(), "pedimova-test", "record"),
  );
  losesNothingBetweenTabs(new IDBFactory(), 100);
});
