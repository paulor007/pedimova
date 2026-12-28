import { useEffect, useEffectEvent, useState } from "react";

import type { OrderStatus } from "../../../domain/orderStatus";
import type { OrderDetail } from "../../../services/orderService";
import { useServices } from "../../../services/servicesContext";

/**
 * How long until the order is asked again, in each situation that changes
 * without anyone on this screen (RF17): the stock answers in a moment, and
 * a payment takes minutes. In the others, the order waits for people.
 */
const PAUSE_MS: Partial<Record<OrderStatus, number>> = {
  PENDING: 2_000,
  AWAITING_PAYMENT: 10_000,
};

/** After an answer that did not come, whatever the situation. */
const PAUSE_AFTER_FAILURE_MS = 10_000;

type Live = Readonly<{
  number: number | null;
  /** The last answer; undefined before the first, null for no such order */
  detail: OrderDetail | null | undefined;
  /** Why the last read failed, if it did; the last answer stays */
  error: unknown;
}>;

/**
 * An order that stays up to date by itself while it is being processed. It
 * asks only while someone can see the page, and the API sends the order
 * again only when it changed. The order this answers is the same object
 * while nothing changes.
 */
export function useLiveOrder(number: number | null) {
  const { orders } = useServices();
  const [attempt, setAttempt] = useState(0);
  const [live, setLive] = useState<Live>({
    number,
    detail: undefined,
    error: undefined,
  });
  // The address went to another order: nothing of the last one is of use.
  const { detail, error } =
    live.number === number ? live : { detail: undefined, error: undefined };
  const pause = detail ? PAUSE_MS[detail.order.status] : undefined;

  const ask = useEffectEvent((signal: AbortSignal) =>
    number === null
      ? Promise.resolve(null)
      : orders.get(number, { signal, known: detail ?? undefined }),
  );
  const show = useEffectEvent((next: Partial<Live>) =>
    setLive({ number, detail, error: undefined, ...next }),
  );

  /** Asks the order; an answer that comes after the signal is of no use. */
  const read = useEffectEvent((signal: AbortSignal) => {
    ask(signal).then(
      (answer) => {
        if (!signal.aborted) show({ detail: answer });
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
    const timer = setTimeout(
      readIfSeen,
      live.error === undefined ? pause : PAUSE_AFTER_FAILURE_MS,
    );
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
    error,
    /** The screen follows the order by itself */
    following: pause !== undefined,
    /** Asks the order again now */
    reload: () => setAttempt((current) => current + 1),
    /** Shows the order as a change made here left it */
    accept: (changed: OrderDetail) =>
      setLive({ number, detail: changed, error: undefined }),
  };
}
