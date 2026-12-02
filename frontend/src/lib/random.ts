/**
 * Numbers that look random but come from a seed: the same seed always gives
 * the same sequence, so the demonstration data are the same on every restore
 * and in every test. Math.random and crypto.randomUUID cannot be repeated.
 */
export type Random = Readonly<{
  /** A number from 0 (included) to 1 (not included) */
  next: () => number;
  /** A whole number from min to max, both included */
  int: (min: number, max: number) => number;
  /** Lowercase hexadecimal digits */
  hex: (length: number) => string;
}>;

/** The mulberry32 generator: small, fast and good enough for sample data. */
export function seededRandom(seed: number): Random {
  // ">>> 0" keeps every value as an unsigned 32-bit integer.
  let state = seed >>> 0;

  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(min: number, max: number): number {
    return min + Math.floor(next() * (max - min + 1));
  }

  function hex(length: number): string {
    let digits = "";
    for (let i = 0; i < length; i++) {
      digits += int(0, 15).toString(16);
    }
    return digits;
  }

  return { next, int, hex };
}

// Up to the version digit, the first characters of a UUID are free.
const PREFIX_PATTERN = /^[0-9a-f]{0,12}$/;

/**
 * A version 4 UUID drawn from the sequence. A prefix fixes the first
 * characters, so a record can keep the short id people see, such as the
 * "pay_3c91e0" of a payment.
 */
export function randomUuid(random: Random, prefix = ""): string {
  if (!PREFIX_PATTERN.test(prefix)) {
    throw new RangeError(`Invalid UUID prefix: ${prefix}`);
  }
  const digits = prefix + random.hex(32 - prefix.length);
  // RFC 9562: "4" marks the version; 8, 9, a or b marks the variant.
  const variant = "89ab"[parseInt(digits[16], 16) % 4];
  return [
    digits.slice(0, 8),
    digits.slice(8, 12),
    `4${digits.slice(13, 16)}`,
    `${variant}${digits.slice(17, 20)}`,
    digits.slice(20, 32),
  ].join("-");
}
