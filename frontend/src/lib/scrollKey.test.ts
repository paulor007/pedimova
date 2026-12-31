import { describe, expect, it } from "vitest";
import { scrollKeyOf } from "./scrollKey";

const at = (key: string, pathname: string, search = "") => ({
  key,
  pathname,
  search,
  hash: "",
  state: null,
  mask: undefined,
});

describe("scrollKeyOf", () => {
  it("keeps apart the screens that open by their address", () => {
    expect(scrollKeyOf(at("default", "/entrar"))).toBe("/entrar");
    expect(scrollKeyOf(at("default", "/app", "?periodo=30dias"))).toBe(
      "/app?periodo=30dias",
    );
  });

  it("keeps apart two visits to the same screen by its links", () => {
    expect(scrollKeyOf(at("k1", "/app/pedidos"))).toBe("k1");
    expect(scrollKeyOf(at("k2", "/app/pedidos"))).toBe("k2");
  });
});
