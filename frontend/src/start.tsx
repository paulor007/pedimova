import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";

import type { AuthClient, SessionEnd } from "./auth/authClient";
import { configureAuth } from "./auth/currentAuth";
import type { InactivityTracker } from "./auth/inactivity";
import { InactivityContext } from "./auth/inactivityContext";
import { SESSION_END } from "./auth/sessionEnd";
import { ToastProvider } from "./components/ui/toast/ToastProvider";
import { routes } from "./routes";
import { browserServices } from "./services/platformServices";
import { ServicesContext } from "./services/servicesContext";

/** The notice of the access page for each way a session ends. */
const NOTICE: Record<SessionEnd, string> = {
  expired: "expirada",
  "signed-out-elsewhere": "encerrada",
  inactive: "inativa",
};

/** Shows the application, with the session of this browser. */
export function start(auth: AuthClient, activity: InactivityTracker) {
  // The loaders read the session through auth(), so the router is made only
  // after configureAuth.
  configureAuth(auth);
  const router = createBrowserRouter(routes);
  const services = browserServices({
    accessToken: () => auth.accessToken(),
    onUnauthorized: () => auth.reportSessionEnded(),
  });

  // The session ended while a screen was open: back to the access page,
  // which returns to the same screen after entering again.
  auth.onSessionEnded((end) => {
    const { pathname, search } = router.state.location;
    if (!pathname.startsWith("/app")) {
      return;
    }
    const params = new URLSearchParams({
      sessao: NOTICE[end],
      destino: pathname + search,
    });
    void router.navigate(`/entrar?${params}`, {
      replace: true,
      state: SESSION_END,
    });
  });

  // 30 minutes without interaction, in every tab: the session ends.
  activity.subscribe(() => {
    if (activity.state().phase === "ended") {
      const { pathname, search } = router.state.location;
      void auth.endInactiveSession(pathname + search);
    }
  });

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ServicesContext value={services}>
        <InactivityContext value={activity}>
          <ToastProvider>
            <RouterProvider router={router} />
          </ToastProvider>
        </InactivityContext>
      </ServicesContext>
    </StrictMode>,
  );
}
