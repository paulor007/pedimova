import { afterEach, expect, it } from "vitest";

import {
  CHOSEN_PROFILE_KEY,
  clearChosenProfile,
  readChosenProfile,
  writeChosenProfile,
} from "./session";

afterEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

it("keeps the profile chosen in this tab only", () => {
  writeChosenProfile("FINANCE");

  expect(readChosenProfile()).toBe("FINANCE");
  expect(window.localStorage.length).toBe(0);

  clearChosenProfile();
  expect(readChosenProfile()).toBeNull();
});

// A value written by hand in the browser is not a profile.
it.each(["SUPERUSER", "admin", '{"profile":"ADMIN"}', ""])(
  "reads %j as no choice",
  (value) => {
    window.sessionStorage.setItem(CHOSEN_PROFILE_KEY, value);

    expect(readChosenProfile()).toBeNull();
  },
);
