import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";

import { authConfig, SILENT_RETURN_PATH } from "./auth/authConfig";
import { configureAuth } from "./auth/currentAuth";
import { oidcAuthClient } from "./auth/oidcAuthClient";
import { ToastProvider } from "./components/ui/toast/ToastProvider";
import "./index.css";
import { browserServices } from "./services/platformServices";
import { ServicesContext } from "./services/servicesContext";

const auth = oidcAuthClient(authConfig());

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
      sessao: end === "expired" ? "expirada" : "encerrada",
      destino: pathname + search,
    });
    void router.navigate(`/entrar?${params}`, { replace: true });
  });

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ServicesContext value={services}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </ServicesContext>
    </StrictMode>,
  );
}
