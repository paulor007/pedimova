/** Minutes and seconds until a moment, as in "14:59"; "00:00" once it passed. */
export function formatTimeLeft(until: string, now: number): string {
  const seconds = Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));
  const two = (value: number) => String(value).padStart(2, "0");

  return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;
}
