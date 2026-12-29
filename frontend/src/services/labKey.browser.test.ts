import { afterEach, expect, it, vi } from "vitest";

import { browserLabKey } from "./labKey";

const NAME = "pedimova.laboratorio";

afterEach(() => localStorage.removeItem(NAME));

it("keeps the key for every tab of the browser", () => {
  const key = browserLabKey();
  expect(key.read()).toBeNull();

  key.keep("a-chave");

  expect(key.read()).toBe("a-chave");
  expect(browserLabKey().read()).toBe("a-chave");

  key.forget();
  expect(browserLabKey().read()).toBeNull();
});

it("tells when it changes, here or in another tab, until nobody listens", () => {
  const key = browserLabKey();
  const heard = vi.fn();
  const stop = key.subscribe(heard);

  key.keep("a-chave");
  expect(heard).toHaveBeenCalledTimes(1);

  // What the browser sends to the other tabs of the same address.
  window.dispatchEvent(new StorageEvent("storage", { key: NAME }));
  expect(heard).toHaveBeenCalledTimes(2);
  window.dispatchEvent(new StorageEvent("storage", { key: "outra-coisa" }));
  expect(heard).toHaveBeenCalledTimes(2);

  stop();
  key.forget();
  window.dispatchEvent(new StorageEvent("storage", { key: NAME }));
  expect(heard).toHaveBeenCalledTimes(2);
});

// As with the storage of the site blocked.
it("keeps it in the page when the browser keeps nothing", () => {
  const blocked = {
    get localStorage(): Storage {
      throw new DOMException("Blocked", "SecurityError");
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as Window;
  const key = browserLabKey(blocked);

  key.keep("a-chave");
  expect(key.read()).toBe("a-chave");
  key.forget();
  expect(key.read()).toBeNull();
});
