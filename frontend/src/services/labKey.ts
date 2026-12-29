/**
 * The key of the session of the lab that this browser started (RN26). It is
 * what proves that the session is its own, so it goes only to the calls that
 * need it, and never to the screens.
 */
export type LabKey = Readonly<{
  read: () => string | null;
  keep: (key: string) => void;
  forget: () => void;
  /** Tells when it changes, in this tab or in another one */
  subscribe: (listener: () => void) => () => void;
}>;

const NAME = "pedimova.laboratorio";

/** The header the gateway knows the session by (ADR 0035). */
export function labHeaders(key: string | null): Record<string, string> {
  return key === null ? {} : { "X-Lab-Session": key };
}

/**
 * Keeps the key in the browser, for every tab of it. A browser that keeps
 * nothing has the session only in the page that started it.
 */
export function browserLabKey(target: Window = window): LabKey {
  const listeners = new Set<() => void>();
  let kept: string | null = null;

  function read(): string | null {
    try {
      return target.localStorage.getItem(NAME);
    } catch {
      return kept;
    }
  }

  function write(key: string | null) {
    kept = key;
    try {
      if (key === null) {
        target.localStorage.removeItem(NAME);
      } else {
        target.localStorage.setItem(NAME, key);
      }
    } catch {
      // It stays in this page.
    }
    listeners.forEach((listener) => listener());
  }

  return {
    read,
    keep: write,
    forget: () => write(null),
    subscribe: (listener) => {
      const heard = (event: StorageEvent) => {
        // Null: everything was erased.
        if (event.key === NAME || event.key === null) {
          listener();
        }
      };
      listeners.add(listener);
      target.addEventListener("storage", heard);
      return () => {
        listeners.delete(listener);
        target.removeEventListener("storage", heard);
      };
    },
  };
}
