import { describe, expect, it } from "vitest";

import { paginate } from "./pagination";

const NINE = [1, 2, 3, 4, 5, 6, 7, 8, 9];

describe("paginate", () => {
  it("returns the first page", () => {
    const page = paginate(NINE, 1, 4);

    expect(page.items).toEqual([1, 2, 3, 4]);
    expect(page).toMatchObject({ page: 1, pageCount: 3, first: 1, last: 4 });
  });

  it("returns a last page that is not full", () => {
    const page = paginate(NINE, 3, 4);

    expect(page.items).toEqual([9]);
    expect(page).toMatchObject({ first: 9, last: 9, total: 9 });
  });

  it("brings a page out of range back inside it", () => {
    expect(paginate(NINE, 7, 4).page).toBe(3);
    expect(paginate(NINE, 0, 4).page).toBe(1);
  });

  it.each([0, -2, 2.5])("refuses %s as page size", (pageSize) => {
    expect(() => paginate(NINE, 1, pageSize)).toThrow(RangeError);
  });

  it("has one empty page when there are no rows", () => {
    const page = paginate([], 1, 4);

    expect(page).toMatchObject({ items: [], page: 1, pageCount: 1 });
    expect(page).toMatchObject({ first: 0, last: 0, total: 0 });
  });
});
