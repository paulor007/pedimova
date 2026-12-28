import { useEffect, useEffectEvent, useState } from "react";

import { NOTIFICATION_FOR_STATUS } from "../../../domain/notificationRules";
import type { NotificationRecord } from "../../../services/notificationService";
import type { OrderRecord } from "../../../services/orderService";
import { useServices } from "../../../services/servicesContext";
import { readAfter } from "../records/readAfter";

/** The e-mail of a change leaves a moment after it. */
const EXPECTED_MS = 2_000;
/** An order from before the e-mails never gets one: this many reads, and no more. */
const EXPECTED_READS = 10;
/** While an e-mail waits for its next attempt. */
const RETRYING_MS = 5_000;
const AFTER_FAILURE_MS = 10_000;

type Mails = Readonly<{
  /** The version of the order these answers are about */
  version: number;
  reads: number;
  list: readonly NotificationRecord[] | undefined;
  failed: boolean;
}>;

/** How long until the e-mails are asked again, or undefined when they are over. */
function pauseOf(
  { status }: OrderRecord,
  { list, failed, reads }: Mails,
): number | undefined {
  if (failed) {
    return AFTER_FAILURE_MS;
  }
  if (list === undefined) {
    return undefined;
  }
  if (list.some((mail) => mail.status === "RETRYING")) {
    return RETRYING_MS;
  }
  const expected = NOTIFICATION_FOR_STATUS[status];
  return expected !== null &&
    !list.some((mail) => mail.kind === expected) &&
    reads < EXPECTED_READS
    ? EXPECTED_MS
    : undefined;
}

/**
 * The e-mails to the customer of an order (RF25), up to date by themselves
 * while one is on its way. They are another service: when it does not answer,
 * the order is still shown.
 */
export function useOrderNotifications(order: OrderRecord) {
  const { notifications } = useServices();
  const { number, version } = order;
  const [mails, setMails] = useState<Mails>({
    version,
    reads: 0,
    list: undefined,
    failed: false,
  });
  const pause = pauseOf(order, mails);

  const read = useEffectEvent((signal: AbortSignal) => {
    const show = (answer: Partial<Mails>) => {
      if (signal.aborted) {
        return;
      }
      setMails((last) => ({
        list: last.list,
        failed: false,
        version,
        // A change of the order brings another e-mail to wait for.
        reads: last.version === version ? last.reads + 1 : 1,
        ...answer,
      }));
    };
    notifications.ofOrder(number, { signal }).then(
      (list) => show({ list }),
      () => show({ failed: true }),
    );
  });

  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal);
    return () => controller.abort();
  }, [number, version]);

  // Each answer sets new `mails`, and with them the time of the next one.
  useEffect(
    () =>
      pause === undefined
        ? undefined
        : readAfter(pause, (signal) => read(signal)),
    [mails, pause],
  );

  return { list: mails.list, failed: mails.failed };
}
