import { onlyDigits } from "../lib/masks";

/** A card of the simulated provider, and what comes of paying with it. */
export type TestCard = Readonly<{
  number: string;
  approved: boolean;
  label: string;
}>;

/**
 * The only cards version 1 takes (ADR 0025): numbers published for tests,
 * which no bank gives to anyone. The provider has the same list, and a test
 * keeps the two equal.
 */
export const TEST_CARDS: readonly TestCard[] = [
  { number: "4111111111111111", approved: true, label: "Visa" },
  { number: "5555555555554444", approved: true, label: "Mastercard" },
  { number: "4000000000009995", approved: false, label: "sem limite" },
  { number: "4000000000000002", approved: false, label: "negado pelo banco" },
];

/**
 * Whether the number is one of the tests. The screen asks this before it
 * sends anything: the number of a real card, typed by mistake, never leaves
 * the browser.
 */
export function isTestCard(number: string): boolean {
  const digits = onlyDigits(number);
  return TEST_CARDS.some((card) => card.number === digits);
}
