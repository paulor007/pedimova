import { expect, it } from "vitest";

import { formatDuration } from "./duration";

it.each([
  [0, "0 ms"],
  [47.4, "47 ms"],
  [999, "999 ms"],
  [1000, "1 s"],
  [2340, "2,3 s"],
])("writes %s ms as %s", (ms, text) => {
  expect(formatDuration(ms)).toBe(text);
});
