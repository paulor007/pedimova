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

const exactDateTime = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "America/Sao_Paulo",
});

/** With the seconds, for what happens many times in a minute. */
export function formatExactDateTime(iso: string): string {
  return exactDateTime.format(new Date(iso));
}

const time = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

/** The time of a moment in milliseconds, as the screen shows it: "14:26". */
export function formatTime(milliseconds: number): string {
  return time.format(new Date(milliseconds));
}

// Brazil has had no daylight saving time since 2019, so Brasília is always
// three hours behind UTC; a fixed offset keeps the written times readable.
const BRASILIA_OFFSET_MS = -3 * 60 * 60 * 1000;

// D1: every instant carries its offset. Without one, Date.parse would read
// the text in the time zone of whatever computer runs the code.
const INSTANT_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Milliseconds since 1970, or NaN when the text is not a real moment.
 * Date.parse accepts 30 February and 24:00 by rolling them over to the next
 * day; a real date and time survive the trip through Date.UTC unchanged.
 */
function parseInstant(text: string): number {
  const match = INSTANT_PATTERN.exec(text);
  if (match === null) {
    return Number.NaN;
  }
  const [year, month, day, hour, minute, second] = match
    .slice(1, 7)
    .map((part) => Number(part ?? "0"));
  const written = new Date(
    Date.UTC(year, month - 1, day, hour, minute, second),
  );
  const real =
    written.getUTCFullYear() === year &&
    written.getUTCMonth() === month - 1 &&
    written.getUTCDate() === day &&
    written.getUTCHours() === hour &&
    written.getUTCMinutes() === minute &&
    written.getUTCSeconds() === second;
  return real ? Date.parse(text) : Number.NaN;
}

/** Milliseconds since 1970, from an ISO instant; a broken one is a code mistake. */
function toMilliseconds(instant: string): number {
  const ms = parseInstant(instant);
  if (Number.isNaN(ms)) {
    throw new RangeError(`Invalid instant: ${instant}`);
  }
  return ms;
}

/** True when the text is an instant with offset and a real date and time. */
export function isValidInstant(text: string): boolean {
  return !Number.isNaN(parseInstant(text));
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

/** The same moment, written as the platform stores it (Brasília time). */
export function normalizeInstant(instant: string): string {
  return toInstant(toMilliseconds(instant));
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

/** True for a day as a date field writes it, "2026-10-19", from 2000 on. */
export function isCalendarDay(text: string): boolean {
  return /^2\d{3}-/.test(text) && isValidInstant(startOfDay(text));
}

/** The day in Brasília some days before a moment: today, with zero. */
export function calendarDay(milliseconds: number, daysBefore = 0): string {
  return toInstant(milliseconds - daysBefore * 24 * 60 * 60 * 1000).slice(
    0,
    10,
  );
}

/** Midnight in Brasília at the start of the day. */
export function startOfDay(day: string): string {
  return `${day}T00:00:00-03:00`;
}

/** Midnight at the end of the day, where the next one starts. */
export function startOfNextDay(day: string): string {
  return addMinutes(startOfDay(day), 24 * 60);
}
