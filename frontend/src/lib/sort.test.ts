import { describe, expect, it } from "vitest";

import { sortRows } from "./sort";

type Item = { name: string; price: number };

const ITEMS: readonly Item[] = [
  { name: "Caderno", price: 3290 },
  { name: "Água sanitária", price: 990 },
  { name: "Balde", price: 2490 },
];

describe("sortRows", () => {
  it("sorts numbers up and down", () => {
    const up = sortRows(ITEMS, (item) => item.price, "asc");
    const down = sortRows(ITEMS, (item) => item.price, "desc");

    expect(up.map((item) => item.price)).toEqual([990, 2490, 3290]);
    expect(down.map((item) => item.price)).toEqual([3290, 2490, 990]);
  });

  it("sorts text in Portuguese order, with accents in place", () => {
    const sorted = sortRows(ITEMS, (item) => item.name, "asc");

    expect(sorted.map((item) => item.name)).toEqual([
      "Água sanitária",
      "Balde",
      "Caderno",
    ]);
  });

  it("puts numbers inside text in numeric order", () => {
    const sorted = sortRows(["Item 10", "Item 9"], (text) => text, "asc");

    expect(sorted).toEqual(["Item 9", "Item 10"]);
  });

  it("leaves the original list untouched", () => {
    sortRows(ITEMS, (item) => item.price, "asc");

    expect(ITEMS[0].name).toBe("Caderno");
  });
});
