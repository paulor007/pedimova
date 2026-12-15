import { useEffect, useEffectEvent, useState } from "react";

/** Where the data of a screen are: on the way, here, or failed. */
export type LoadState<T> = (
  | Readonly<{ status: "loading"; data: undefined; error: undefined }>
  | Readonly<{ status: "ready"; data: T; error: undefined }>
  | Readonly<{ status: "error"; data: undefined; error: unknown }>
) &
  Readonly<{
    /**
     * The last data that arrived, for any key: a screen that reloads the
     * same record can keep showing it, instead of a placeholder.
     */
    latest: T | undefined;
    /** Asks the data again, for the same key */
    reload: () => void;
  }>;

type Result<T> = Readonly<{ request: string; latest: T | undefined }> &
  (
    | Readonly<{ status: "ready"; data: T }>
    | Readonly<{ status: "error"; error: unknown }>
  );

/**
 * Loads the data of a screen, again whenever the key changes and whenever
 * the screen calls reload. The call of a key that changed, or of a screen
 * that closed, is given up through its signal, so a late answer never takes
 * the place of a newer one.
 */
export function useLoad<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
): LoadState<T> {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(null);
  const request = `${attempt} ${key}`;
  const start = useEffectEvent(load);

  useEffect(() => {
    const controller = new AbortController();

    start(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setResult({ request, status: "ready", data, latest: data });
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setResult((previous) => ({
            request,
            status: "error",
            error,
            latest: previous?.latest,
          }));
        }
      },
    );

    return () => controller.abort();
  }, [request]);

  const reload = () => setAttempt((current) => current + 1);
  const latest = result?.latest;

  if (result?.request !== request) {
    return {
      status: "loading",
      data: undefined,
      error: undefined,
      latest,
      reload,
    };
  }
  return result.status === "ready"
    ? { status: "ready", data: result.data, error: undefined, latest, reload }
    : {
        status: "error",
        data: undefined,
        error: result.error,
        latest,
        reload,
      };
}
