import { describe, expect, it } from "vitest";

import { randomUuid, seededRandom } from "./random";

describe("seededRandom", () => {
  it("starts the mulberry32 sequence of the seed", () => {
    // Fixed values: if the algorithm changes, the demonstration ids change.
    const random = seededRandom(1);
    expect([random.next(), random.next(), random.next()]).toEqual([
      0.6270739405881613, 0.002735721180215478, 0.5274470399599522,
    ]);
  });

  it("repeats the sequence for the same seed and changes it for another", () => {
    const draw = (seed: number) => {
      const random = seededRandom(seed);
      return Array.from({ length: 5 }, () => random.next());
    };

    expect(draw(20261019)).toEqual(draw(20261019));
    expect(draw(20261019)).not.toEqual(draw(20261020));
  });

  it("draws whole numbers that reach both limits and never pass them", () => {
    const random = seededRandom(7);
    const drawn = new Set(Array.from({ length: 500 }, () => random.int(1, 6)));

    expect([...drawn].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("writes lowercase hexadecimal digits", () => {
    expect(seededRandom(7).hex(40)).toMatch(/^[0-9a-f]{40}$/);
  });
});

// Version 4 in the third group; 8, 9, a or b at the start of the fourth.
const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("randomUuid", () => {
  it("makes version 4 UUIDs", () => {
    const random = seededRandom(7);
    const uuids = Array.from({ length: 50 }, () => randomUuid(random));

    for (const uuid of uuids) {
      expect(uuid).toMatch(UUID_V4);
    }
    expect(new Set(uuids).size).toBe(50);
  });

  it("keeps the prefix that people see", () => {
    const uuid = randomUuid(seededRandom(7), "3c91e0");

    expect(uuid).toMatch(UUID_V4);
    expect(uuid.startsWith("3c91e0")).toBe(true);
  });

  it.each(["3C91E0", "pay_3c", "0123456789abc"])(
    "refuses the prefix %s",
    (prefix) => {
      expect(() => randomUuid(seededRandom(7), prefix)).toThrow(RangeError);
    },
  );
});
