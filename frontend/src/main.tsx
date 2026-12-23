import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";

import type { SessionEnd } from "./auth/authClient";
import { authConfig, SILENT_RETURN_PATH } from "./auth/authConfig";
import { configureAuth } from "./auth/currentAuth";
import { inactivityTracker } from "./auth/inactivity";
import { InactivityContext } from "./auth/inactivityContext";
import { oidcAuthClient } from "./auth/oidcAuthClient";
import { SESSION_END } from "./auth/sessionEnd";
import { ToastProvider } from "./components/ui/toast/ToastProvider";
import "./index.css";
import { browserServices } from "./services/platformServices";
import { ServicesContext } from "./services/servicesContext";

/** The notice of the access page for each way a session ends. */
const NOTICE: Record<SessionEnd, string> = {
  expired: "expirada",
  "signed-out-elsewhere": "encerrada",
  inactive: "inativa",
};

// The interactions of the person, counted with the other tabs (ADR 0015).
const activity = inactivityTracker({
  window,
  document,
  storage: window.localStorage,
});
const auth = oidcAuthClient(authConfig(), activity);

if (
  window.location.pathname === SILENT_RETURN_PATH &&
  window.parent !== window
) {
  // The hidden frame that renews the session after a reload: it only hands
  // the answer of the identity provider to the page around it.
  void auth.completeSilentSignIn(window.location.href);
} else {
  configureAuth(auth);
  void start();
}

async function start() {
  // The loaders read the session through auth(), so the router is made only
  // after configureAuth.
  const { router } = await import("./router");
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
