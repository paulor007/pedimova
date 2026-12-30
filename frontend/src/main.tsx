import { authConfig, SILENT_RETURN_PATH } from "./auth/authConfig";
import { inactivityTracker } from "./auth/inactivity";
import { oidcAuthClient } from "./auth/oidcAuthClient";
import "./index.css";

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
  // the answer of the identity provider to the page around it, and needs none
  // of the screens.
  void auth.completeSilentSignIn(window.location.href);
} else {
  if (window.location.pathname.startsWith("/app")) {
    // Asked for now, and not only when the router gets to the route.
    void import("./screens");
  }
  void import("./start").then(({ start }) => start(auth, activity));
}
