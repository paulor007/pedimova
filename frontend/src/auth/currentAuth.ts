import type { AuthClient } from "./authClient";

let current: AuthClient | null = null;

/** Sets the client of this page: the real one in start.tsx, a fake in tests. */
export function configureAuth(client: AuthClient): void {
  current = client;
}

/** The client of this page. */
export function auth(): AuthClient {
  if (current === null) {
    throw new Error("configureAuth must run before the routes.");
  }

  return current;
}
