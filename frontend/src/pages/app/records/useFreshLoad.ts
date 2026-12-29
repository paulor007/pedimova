import { useEffect, useEffectEvent, useState } from "react";

import { readAfter } from "./readAfter";

/** How long a part of a screen shows the same answer, if it says nothing else. */
const PAUSE_MS = 15_000;

/** A part of a screen: what it shows, and whether the last read failed. */
export type Fresh<T> = Readonly<{
  /** The last answer; undefined before the first */
  value: T | undefined;
  /** When that answer came, in milliseconds */
  at: number | undefined;
  /** Why the last read failed, if it did; the last answer stays */
  error: unknown;
  /** The person asked again, and the answer has not come yet */
  retrying: boolean;
  retry: () => void;
}>;

type Last<T> = Readonly<{
  key: string;
  attempt: number;
  value: T | undefined;
  at: number | undefined;
  error: unknown;
}>;

/**
 * Loads a part of a screen and keeps it up to date by itself, while someone
 * can see the page. Each part is read apart from the others, so a service that
 * does not answer takes only its own part with it; and a part that already had
 * an answer keeps it, and says how old it is.
 */
export function useFreshLoad<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
  pauseMs: number = PAUSE_MS,
): Fresh<T> {
  const [attempt, setAttempt] = useState(0);
  const [last, setLast] = useState<Last<T> | null>(null);
  const known = last?.key === key ? last : null;

  const read = useEffectEvent((signal: AbortSignal) => {
    const show = (answer: Pick<Last<T>, "value" | "at" | "error">) => {
      if (!signal.aborted) {
        setLast({ key, attempt, ...answer });
      }
    };
    load(signal).then(
      (value) => show({ value, at: Date.now(), error: undefined }),
      (error: unknown) => show({ value: known?.value, at: known?.at, error }),
    );
  });

  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal);
    return () => controller.abort();
  }, [key, attempt]);

  // Each answer sets a new `last`, and with it the time of the next one.
  useEffect(
    () =>
      last?.key === key && last.attempt === attempt
        ? readAfter(pauseMs, (signal) => read(signal))
        : undefined,
    [last, key, attempt, pauseMs],
  );

  return {
    value: known?.value,
    at: known?.at,
    error: known?.error,
    retrying: known !== null && known.attempt !== attempt,
    retry: () => setAttempt((current) => current + 1),
  };
}
