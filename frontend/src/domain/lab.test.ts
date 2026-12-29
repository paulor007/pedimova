import { expect, it } from "vitest";

import { shortLabCode } from "./lab";

it("writes a session with four characters", () => {
  expect(shortLabCode("lab-7f3kq2mzab4cdefg")).toBe("lab-7F3K");
});
