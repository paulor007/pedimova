import { useRouteLoaderData } from "react-router";

import { APP_ROUTE_ID, type appLoader } from "./authRoutes";
import type { Session } from "./session";

/** Session of the visitor, for components rendered inside the internal area. */
export function useSession(): Session {
  const loaderData = useRouteLoaderData<typeof appLoader>(APP_ROUTE_ID);

  if (!loaderData) {
    throw new Error("useSession must be used inside the internal area.");
  }

  return loaderData.session;
}
