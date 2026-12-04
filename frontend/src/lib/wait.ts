/**
 * Resolves after the given time; stands in for a server reply in demos.
 * With a signal, the wait can be cancelled: it then rejects at once with the
 * signal's reason (an AbortError, unless the caller gave another one).
 */
export function wait(
  milliseconds: number,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal === undefined) {
      setTimeout(resolve, milliseconds);
      return;
    }
    // Cancelled before it started: there is nothing to wait for.
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      // One signal may serve many calls and outlive them all: a listener
      // left behind would stay in memory for as long as the signal does.
      signal.removeEventListener("abort", stop);
      resolve();
    }, milliseconds);
    signal.addEventListener("abort", stop, { once: true });
  });
}
