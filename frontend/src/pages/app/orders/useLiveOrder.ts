import { useEffect, useEffectEvent, useState } from "react";

import type { OrderDetail } from "../../../services/orderService";
import type { PaymentRecord } from "../../../services/paymentService";
import { useServices } from "../../../services/servicesContext";

/** While the platform is working: the next answer comes in a moment. */
const QUICK_MS = 2_000;
/** While someone is about to pay. */
const WAITING_MS = 5_000;
/** After an answer that did not come. */
const AFTER_FAILURE_MS = 10_000;

/** The payment of the order; undefined when it is not known. */
export type OrderPayment = PaymentRecord | null | undefined;

/**
 * How long until the order is asked again while it changes without anyone on
 * this screen (RF17), or undefined when it waits for people.
 */
function pauseOf(
  { order }: OrderDetail,
  payment: OrderPayment,
): number | undefined {
  switch (order.status) {
    case "PENDING":
      return QUICK_MS;
    case "AWAITING_PAYMENT":
      // Without a charge yet, or with an answer the order has not heard.
      return payment === undefined || payment?.status === "AWAITING_PAYMENT"
        ? WAITING_MS
        : QUICK_MS;
    case "CANCELLED": {
      // The charge is still being closed, or the money given back.
      const closing =
        payment?.status === "AWAITING_PROVIDER" ||
        payment?.status === "AWAITING_PAYMENT" ||
        payment?.status === "APPROVED";
      const refunded = order.timeline.some(
        (entry) => entry.kind === "REFUND_COMPLETED",
      );
      return closing || (payment?.status === "REFUNDED" && !refunded)
        ? QUICK_MS
        : undefined;
    }
    default:
      return undefined;
  }
}

type Live = Readonly<{
  number: number | null;
  /** The last answer; undefined before the first, null for no such order */
  detail: OrderDetail | null | undefined;
  payment: OrderPayment;
  /** The payments did not answer the last time; the order did */
  paymentFailed: boolean;
  /** Why the last read failed, if it did; the last answer stays */
  error: unknown;
}>;

const NOTHING_YET = {
  detail: undefined,
  payment: undefined,
  paymentFailed: false,
  error: undefined,
} as const;

/**
 * An order, with its payment, that stays up to date by itself while it is
 * being processed. It asks only while someone can see the page, and the API
 * sends the order again only when it changed. The order this answers is the
 * same object while nothing changes. The payments are another service: when
 * they do not answer, the order is still shown.
 */
export function useLiveOrder(
  number: number | null,
  { withPayment }: Readonly<{ withPayment: boolean }>,
) {
  const { orders, payments } = useServices();
  const [attempt, setAttempt] = useState(0);
  const [live, setLive] = useState<Live>({ number, ...NOTHING_YET });
  // The address went to another order: nothing of the last one is of use.
  const { detail, payment, paymentFailed, error } =
    live.number === number ? live : NOTHING_YET;
  const working = detail ? pauseOf(detail, payment) : undefined;
  const failed = error !== undefined || paymentFailed;
  const missing = Boolean(detail) && paymentFailed;
  const pause =
    failed && (working !== undefined || missing) ? AFTER_FAILURE_MS : working;

  const ask = useEffectEvent(async (signal: AbortSignal) => {
    if (number === null) {
      return { detail: null };
    }
    const [answer, paid] = await Promise.all([
      orders.get(number, { signal, known: detail ?? undefined }),
      withPayment
        ? payments.ofOrder(number, { signal }).then(
            (found) => ({ payment: found, paymentFailed: false }),
            () => ({ paymentFailed: true }),
          )
        : {},
    ]);
    return { detail: answer, ...paid };
  });
  const show = useEffectEvent((next: Partial<Live>) =>
    setLive({
      number,
      detail,
      payment,
      paymentFailed,
      error: undefined,
      ...next,
    }),
  );

  /** Asks the order; an answer that comes after the signal is of no use. */
  const read = useEffectEvent((signal: AbortSignal) => {
    ask(signal).then(
      (answer) => {
        if (!signal.aborted) show(answer);
      },
      (failure: unknown) => {
        if (!signal.aborted) show({ error: failure });
      },
    );
  });

  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal);
    return () => controller.abort();
  }, [number, attempt]);

  // Each answer sets a new `live`, and with it the time of the next one.
  useEffect(() => {
    if (pause === undefined) {
      return;
    }
    const controller = new AbortController();
    const readIfSeen = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        read(controller.signal);
      }
    };
    const timer = setTimeout(readIfSeen, pause);
    // Back to the page, the order is asked at once.
    document.addEventListener("visibilitychange", readIfSeen);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", readIfSeen);
    };
  }, [live, pause]);

  return {
    detail,
    payment,
    paymentFailed,
    error,
    /** The screen follows the order by itself */
    following: working !== undefined,
    /** Asks the order again now */
    reload: () => setAttempt((current) => current + 1),
    /** Shows the order as a change made here left it */
    accept: (changed: OrderDetail) => {
      setLive({
        number,
        detail: changed,
        payment,
        paymentFailed,
        error: undefined,
      });
      // What the change means for the payment is not known here yet.
      setAttempt((current) => current + 1);
    },
  };
}
