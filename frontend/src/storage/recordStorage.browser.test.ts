import { describe } from "vitest";

import { indexedDbRecordStorage } from "./recordStorage";
import {
  keepsTheContract,
  losesNothingBetweenTabs,
} from "./recordStorageContract";

// The real thing that fake-indexeddb imitates in Node, here in Chromium.
describe("a record kept in the IndexedDB of Chromium", () => {
  // A database of its own for each test: no test sees another's record.
  keepsTheContract(() =>
    indexedDbRecordStorage(indexedDB, crypto.randomUUID(), "record"),
  );
  losesNothingBetweenTabs(indexedDB, 200);
});
