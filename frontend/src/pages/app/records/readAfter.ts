/**
 * Reads after the pause, and at once when the person comes back to the page;
 * never while nobody can see it. Returns how to give up: an answer that comes
 * after that is of no use, and the signal says so.
 */
export function readAfter(
  pauseMs: number,
  read: (signal: AbortSignal) => void,
): () => void {
  const controller = new AbortController();
  const readIfSeen = () => {
    if (!document.hidden) {
      clearTimeout(timer);
      read(controller.signal);
    }
  };
  const timer = setTimeout(readIfSeen, pauseMs);
  document.addEventListener("visibilitychange", readIfSeen);
  return () => {
    controller.abort();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", readIfSeen);
  };
}
