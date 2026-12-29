import { calendarDay } from "../../../lib/dates";

/** The periods of the panel (T03), as its address says them. */
export const PERIODS = ["hoje", "7dias", "30dias"] as const;

export type Period = (typeof PERIODS)[number];

/** What the panel opens with; it stays out of the address. */
export const DEFAULT_PERIOD: Period = "7dias";

export const PERIOD: Record<
  Period,
  Readonly<{ label: string; hint: string; daysBefore: number }>
> = {
  hoje: { label: "Hoje", hint: "hoje", daysBefore: 0 },
  "7dias": { label: "7 dias", hint: "últimos 7 dias", daysBefore: 6 },
  "30dias": { label: "30 dias", hint: "últimos 30 dias", daysBefore: 29 },
};

/** The first day of the period, which ends now: today is one of the 7 days. */
export function firstDay(period: Period, now: number): string {
  return calendarDay(now, PERIOD[period].daysBefore);
}
