/** Always Brasília time, whatever the clock of the computer showing it. */
const dateTime = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

/** ISO date and time as the screen shows it: "19/10/2026, 14:26". */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

// Brazil has had no daylight saving time since 2019, so Brasília is always
// three hours behind UTC; a fixed offset keeps the written times readable.
const BRASILIA_OFFSET_MS = -3 * 60 * 60 * 1000;

// D1: every instant carries its offset. Without one, Date.parse would read
// the text in the time zone of whatever computer runs the code.
const INSTANT_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** Milliseconds since 1970, from an ISO instant; a broken one is a code mistake. */
function toMilliseconds(instant: string): number {
  const ms = INSTANT_PATTERN.test(instant) ? Date.parse(instant) : Number.NaN;
  if (Number.isNaN(ms)) {
    throw new RangeError(`Invalid instant: ${instant}`);
  }
  return ms;
}

/**
 * An instant as the platform stores it: Brasília time, to the second, such
 * as "2026-10-19T14:30:00-03:00".
 */
export function toInstant(milliseconds: number): string {
  // Shifting by the offset makes the UTC fields of the date read Brasília time.
  const shifted = new Date(milliseconds + BRASILIA_OFFSET_MS);
  return `${shifted.toISOString().slice(0, 19)}-03:00`;
}

/** The instant some minutes later (or earlier, with a negative number). */
export function addMinutes(instant: string, minutes: number): string {
  return toInstant(toMilliseconds(instant) + minutes * 60_000);
}

/** True when the instant is the reference or comes after it, whatever the offsets. */
export function isAtOrAfter(instant: string, reference: string): boolean {
  return toMilliseconds(instant) >= toMilliseconds(reference);
}

/** The instant some seconds later (or earlier, with a negative number). */
export function addSeconds(instant: string, seconds: number): string {
  return toInstant(toMilliseconds(instant) + seconds * 1000);
}

/** Whole seconds from one instant to another; negative when it goes back. */
export function secondsBetween(from: string, to: string): number {
  return Math.round((toMilliseconds(to) - toMilliseconds(from)) / 1000);
}
