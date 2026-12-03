import type { IsoDateTime } from "../domain/common";
import { addSeconds, isAtOrAfter, normalizeInstant } from "../lib/dates";

/** RN31: the demonstration data go back to the scenario every day at 3h. */
export const DAILY_RESTORE_TIME = "03:00:00";

const ONE_DAY_SECONDS = 24 * 60 * 60;

/** The last daily restore time (Brasília) at or before the moment given. */
export function lastDailyRestore(now: IsoDateTime): IsoDateTime {
  const date = normalizeInstant(now).slice(0, 10);
  const today = `${date}T${DAILY_RESTORE_TIME}-03:00`;
  return isAtOrAfter(now, today) ? today : addSeconds(today, -ONE_DAY_SECONDS);
}

/** True when data restored at that moment have missed a daily restore. */
export function isRestoreDue(
  restoredAt: IsoDateTime,
  now: IsoDateTime,
): boolean {
  return !isAtOrAfter(restoredAt, lastDailyRestore(now));
}
