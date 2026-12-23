import {
  ErrorTimeout,
  InMemoryWebStorage,
  UserManager,
  WebStorageStateStore,
  type User,
} from "oidc-client-ts";

import { isUserProfile } from "../domain/userProfile";
import {
  AuthUnavailableError,
  type AuthClient,
  type SessionEnd,
  type SignInState,
  type SignOutState,
} from "./authClient";
import {
  SIGN_IN_RETURN_PATH,
  SIGN_OUT_RETURN_PATH,
  SILENT_RETURN_PATH,
  type AuthConfig,
} from "./authConfig";
import type { InactivityTracker } from "./inactivity";
import {
  checkSession,
  clearChosenProfile,
  PROFILE_SLUG,
  readChosenProfile,
  writeChosenProfile,
} from "./session";

/*
 * The client of the identity provider in the browser (ADR 0014), over
 * oidc-client-ts: authorization code with PKCE S256, as the realm requires.
 *
 * - The tokens live only in the memory of the page, never in localStorage
 *   or sessionStorage: a script that reads the storage finds none, and they
 *   are gone when the tab closes.
 * - A reload loses them; the page then asks the identity provider, from a
 *   hidden frame, for new ones over the session it keeps in its own cookie.
 * - The state of a sign-in on its way (state and PKCE verifier) stays in
 *   the storage of this tab only until the return.
 * - Choosing the profile only says which login page to show and which
 *   profile to enter with; the profiles come from the token.
 * - After 30 minutes without interaction of the person, counted by the
 *   tracker of inactivity, the tokens are no longer renewed and the session
 *   ends, here and in the identity provider (ADR 0015).
 */

/** Seconds before its expiry when an access token is renewed before a call. */
const RENEW_MARGIN_SECONDS = 15;

/** Longest wait for the identity provider before telling it is down. */
const PROVIDER_TIMEOUT_MS = 5_000;

/** Tabs of this browser tell each other that the session ended. */
const CHANNEL_NAME = "pedimova:sessao";
const SIGNED_OUT = "signed-out";
const INACTIVE = "inactive";

/** Held by the one tab that ends the session in the identity provider. */
const END_LOCK = "pedimova:fim-da-sessao";

export function oidcAuthClient(
  config: AuthConfig,
  activity: InactivityTracker,
): AuthClient {
  const manager = new UserManager({
    authority: config.authority,
    client_id: config.clientId,
    redirect_uri: `${config.appOrigin}${SIGN_IN_RETURN_PATH}`,
    silent_redirect_uri: `${config.appOrigin}${SILENT_RETURN_PATH}`,
    post_logout_redirect_uri: `${config.appOrigin}${SIGN_OUT_RETURN_PATH}`,
    response_type: "code",
    scope: "openid profile",
    userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
    stateStore: new WebStorageStateStore({
      store: window.sessionStorage,
      prefix: "pedimova.oidc.",
    }),
    // Renewed below, 30 s before it expires, only while the person uses
    // the platform: the renewal of the library knows nothing of that.
    automaticSilentRenew: false,
    accessTokenExpiringNotificationTimeInSeconds: 30,
    monitorSession: false,
    loadUserInfo: false,
    requestTimeoutInSeconds: PROVIDER_TIMEOUT_MS / 1000,
    silentRequestTimeoutInSeconds: 8,
  });

  const listeners = new Set<(end: SessionEnd) => void>();
  const channel =
    typeof BroadcastChannel === "undefined"
      ? null
      : new BroadcastChannel(CHANNEL_NAME);

  // Whether this tab had a session to lose, so that only a tab inside the
  // platform is sent away when it ends.
  let hadSession = false;
  let restored: Promise<void> | null = null;
  let renewing: Promise<User | null> | null = null;
  // Whether the last renewal failed only for lack of a timely answer.
  let renewalTimedOut = false;
  let signingOut: Promise<void> | null = null;
  // A reload or a new tab after the limit: the session that the identity
  // provider may still keep is not restored.
  let blockedByInactivity = false;

  function tell(end: SessionEnd) {
    for (const listener of listeners) {
      listener(end);
    }
  }

  async function endHere(end: SessionEnd) {
    await manager.removeUser();
    if (hadSession) {
      hadSession = false;
      tell(end);
    }
  }

  manager.events.addAccessTokenExpiring(() => {
    void renew().then((user) => {
      // Refused, or the provider unreachable: the session ends now, as the
      // renewal of the library did (ADR 0014). A late answer is tried again
      // at the next call or when the token expires.
      if (user === null && !renewalTimedOut && !activity.isOver()) {
        void endHere("expired");
      }
    });
  });
  manager.events.addAccessTokenExpired(() => {
    // Past the limit, the end for inactivity takes care of the session.
    if (activity.isOver()) {
      return;
    }
    void renew().then((user) => {
      // Checked again: the limit may pass while the renewal waits.
      if (user === null && !activity.isOver()) {
        void endHere("expired");
      }
    });
  });
  channel?.addEventListener("message", (event: MessageEvent) => {
    if (event.data === SIGNED_OUT) {
      void endHere("signed-out-elsewhere");
    }
    if (event.data === INACTIVE) {
      void endHere("inactive");
    }
  });

  // One renewal at a time: the realm accepts each refresh token only once.
  // None after 30 minutes without interaction: the session is over.
  function renew(): Promise<User | null> {
    if (activity.isOver()) {
      return Promise.resolve(null);
    }
    renewing ??= manager
      .signinSilent()
      .then(async (user) => {
        // Arrived after the session of this tab ended: dropped. Kept, it
        // would open the area again, with the account of before, as soon as
        // another tab signs in. Until then, the end itself removes the
        // tokens, after reading the ID token.
        if (!hadSession) {
          await manager.removeUser();
          return null;
        }
        return user;
      })
      .catch((error: unknown) => {
        renewalTimedOut = error instanceof ErrorTimeout;
        return null;
      })
      .finally(() => {
        renewing = null;
      });
    return renewing;
  }

  async function providerAnswers(): Promise<boolean> {
    try {
      const response = await fetch(
        `${config.authority}/.well-known/openid-configuration`,
        { cache: "no-store", signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS) },
      );
      await response.body?.cancel();
      return response.ok;
    } catch {
      return false;
    }
  }

  // After a reload, once: the session the identity provider keeps, if any.
  // Asked only when the provider answers, so that a provider that is down
  // does not hold the page for the time limit of the hidden frame.
  async function user(): Promise<User | null> {
    restored ??= (async () => {
      if ((await manager.getUser()) !== null) {
        return;
      }
      if (activity.isOver()) {
        blockedByInactivity = true;
        return;
      }
      // Checked again: the limit may pass while the provider answers, and
      // asking for the session would renew it there.
      if ((await providerAnswers()) && !activity.isOver()) {
        const restoredUser = await manager.signinSilent().catch(() => null);
        // Opening or reloading a page is an interaction of the person.
        if (restoredUser !== null) {
          activity.stay();
        }
      }
      // The limit passed during a wait: what arrived is dropped.
      if (activity.isOver()) {
        blockedByInactivity = true;
        await manager.removeUser();
      }
    })();
    await restored;
    return manager.getUser();
  }

  const client: AuthClient = {
    async currentSession({ restore = true } = {}) {
      let current = restore ? await user() : await manager.getUser();
      if (current === null) {
        return blockedByInactivity ? { status: "inactive" } : null;
      }
      if (activity.isOver()) {
        // The end for inactivity is on its way; nothing opens meanwhile.
        return { status: "inactive" };
      }
      if (current.expired) {
        current = await renew();
        // The limit may pass while the renewal waits: nothing opens, and
        // the end for inactivity takes care of the session.
        if (activity.isOver()) {
          return { status: "inactive" };
        }
        if (current === null) {
          hadSession = false;
          await manager.removeUser();
          return { status: "expired" };
        }
      }
      hadSession = true;
      return checkSession(current.profile, readChosenProfile());
    },

    async signIn(state: SignInState) {
      if (!(await providerAnswers())) {
        throw new AuthUnavailableError("The identity provider does not answer");
      }
      try {
        // prompt=login: the person types the password of the profile chosen,
        // even with a session of another account open in the provider.
        await manager.signinRedirect({
          state,
          prompt: "login",
          extraQueryParams: { perfil: PROFILE_SLUG[state.profile] },
        });
      } catch (error) {
        throw new AuthUnavailableError("The sign-in could not start", {
          cause: error,
        });
      }
    },

    async completeSignIn(url: string) {
      const signedIn = await manager.signinRedirectCallback(url);
      const state = (signedIn.state ?? {}) as Partial<SignInState>;
      const chosen = isUserProfile(state.profile) ? state.profile : null;

      // Kept even when the account lacks it, so that every later read
      // refuses the session until it ends.
      if (chosen === null) {
        clearChosenProfile();
      } else {
        writeChosenProfile(chosen);
      }
      restored = Promise.resolve();
      blockedByInactivity = false;
      hadSession = true;
      activity.restart();

      return {
        check: checkSession(signedIn.profile, chosen),
        returnPath:
          typeof state.returnPath === "string" ? state.returnPath : "",
      };
    },

    signOut(state: SignOutState) {
      // Once: a second call would find the token gone and leave without
      // the hint that spares the confirmation page of the provider.
      signingOut ??= (async () => {
        const current = await manager.getUser();
        hadSession = false;
        clearChosenProfile();
        channel?.postMessage(
          state.reason === "inactive" ? INACTIVE : SIGNED_OUT,
        );

        if (!(await providerAnswers())) {
          await manager.removeUser();
          throw new AuthUnavailableError(
            "The identity provider does not answer",
          );
        }
        // Kept after an end for lack of use: should the provider miss the
        // end, a reload still does not restore its session.
        if (state.reason !== "inactive") {
          activity.forget();
        }
        await manager.signoutRedirect({
          id_token_hint: current?.id_token,
          state,
        });
      })().finally(() => {
        signingOut = null;
      });
      return signingOut;
    },

    async completeSignOut(url: string) {
      try {
        const response = await manager.signoutRedirectCallback(url);
        return signOutStateOf(response.userState);
      } catch {
        return { reason: "signed-out" };
      }
    },

    async completeSilentSignIn(url: string) {
      await manager.signinSilentCallback(url);
    },

    async accessToken() {
      let current = await manager.getUser();
      if (current === null) {
        return null;
      }
      if ((current.expires_in ?? 0) <= RENEW_MARGIN_SECONDS) {
        current = await renew();
      }
      // Checked after every wait: past the limit, no call of the screens
      // carries the session, not even with a token that is still valid.
      if (activity.isOver()) {
        return null;
      }
      return current?.access_token ?? null;
    },

    reportSessionEnded() {
      // Past the limit, the end for inactivity takes care of the session:
      // it removes the tokens after reading the ID token that spares the
      // confirmation page of the provider.
      if (activity.isOver()) {
        return;
      }
      void endHere("expired");
    },

    async endInactiveSession(returnPath) {
      if (!hadSession) {
        return;
      }
      try {
        if (!(await endInProvider({ reason: "inactive", returnPath }))) {
          // Another tab ends the session in the provider.
          await endHere("inactive");
        }
      } catch {
        // The provider does not answer: its session ends at its own limit,
        // and this browser does not restore it after a reload.
        tell("inactive");
      }
    },

    onSessionEnded(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };

  /** Whether this tab was the one that ended the session in the provider. */
  function endInProvider(state: SignOutState): Promise<boolean> {
    if (!("locks" in navigator)) {
      return client.signOut(state).then(() => true);
    }
    // Held while the page leaves for the identity provider: a tab that
    // comes a moment later finds it taken and ends only its own session.
    return navigator.locks.request(
      END_LOCK,
      { ifAvailable: true },
      async (lock) => {
        if (lock === null) {
          return false;
        }
        await client.signOut(state);
        return true;
      },
    );
  }

  return client;
}

function signOutStateOf(value: unknown): SignOutState {
  if (
    typeof value === "object" &&
    value !== null &&
    "reason" in value &&
    value.reason === "inactive"
  ) {
    const returnPath = "returnPath" in value ? value.returnPath : "";
    return {
      reason: "inactive",
      returnPath: typeof returnPath === "string" ? returnPath : "",
    };
  }
  if (
    typeof value === "object" &&
    value !== null &&
    "reason" in value &&
    value.reason === "denied"
  ) {
    const profile = "profile" in value ? value.profile : null;
    return {
      reason: "denied",
      profile: isUserProfile(profile) ? profile : null,
    };
  }
  return { reason: "signed-out" };
}
