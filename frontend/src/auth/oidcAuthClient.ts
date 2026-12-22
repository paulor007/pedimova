import {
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
 */

/** Seconds before its expiry when an access token is renewed before a call. */
const RENEW_MARGIN_SECONDS = 15;

/** Longest wait for the identity provider before telling it is down. */
const PROVIDER_TIMEOUT_MS = 5_000;

/** Tabs of this browser tell each other that the session ended. */
const CHANNEL_NAME = "pedimova:sessao";
const SIGNED_OUT = "signed-out";

export function oidcAuthClient(config: AuthConfig): AuthClient {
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
    // Renewed in the background 30 s before it expires.
    automaticSilentRenew: true,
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
  let signingOut: Promise<void> | null = null;

  async function endHere(end: SessionEnd) {
    await manager.removeUser();
    if (hadSession) {
      hadSession = false;
      for (const listener of listeners) {
        listener(end);
      }
    }
  }

  manager.events.addSilentRenewError(() => {
    void endHere("expired");
  });
  manager.events.addAccessTokenExpired(() => {
    void renew().then((user) => {
      if (user === null) {
        void endHere("expired");
      }
    });
  });
  channel?.addEventListener("message", (event: MessageEvent) => {
    if (event.data === SIGNED_OUT) {
      void endHere("signed-out-elsewhere");
    }
  });

  // One renewal at a time: the realm accepts each refresh token only once.
  function renew(): Promise<User | null> {
    renewing ??= manager
      .signinSilent()
      .catch(() => null)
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
      if ((await manager.getUser()) === null && (await providerAnswers())) {
        await manager.signinSilent().catch(() => null);
      }
    })();
    await restored;
    return manager.getUser();
  }

  return {
    async currentSession({ restore = true } = {}) {
      let current = restore ? await user() : await manager.getUser();
      if (current === null) {
        return null;
      }
      if (current.expired) {
        current = await renew();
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
      hadSession = true;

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
        channel?.postMessage(SIGNED_OUT);

        if (!(await providerAnswers())) {
          await manager.removeUser();
          throw new AuthUnavailableError(
            "The identity provider does not answer",
          );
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
      return current?.access_token ?? null;
    },

    reportSessionEnded() {
      void endHere("expired");
    },

    onSessionEnded(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function signOutStateOf(value: unknown): SignOutState {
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
