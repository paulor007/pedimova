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
