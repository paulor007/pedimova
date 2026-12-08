import { describe } from "vitest";

import { indexedDbRecordStorage } from "./recordStorage";
import {
  keepsTheContract,
  losesNothingBetweenTabs,
} from "./recordStorageContract";

// The real thing that fake-indexeddb imitates in Node, in each browser the
// run asks for: Chromium by default, Firefox and WebKit in the CI too.
describe("a record kept in the IndexedDB of a real browser", () => {
  // A database of its own for each test: no test sees another's record.
  keepsTheContract(() =>
    indexedDbRecordStorage(indexedDB, crypto.randomUUID(), "record"),
  );
  losesNothingBetweenTabs(indexedDB, 200);
});
