import type { UserProfile } from "../domain/userProfile";
import type {
  AuthClient,
  SessionEnd,
  SignInResult,
  SignInState,
  SignOutState,
} from "./authClient";
import type { SessionCheck } from "./session";

/*
 * For the tests of the routes and screens: an identity provider that answers
 * what the test says and records what the application asked of it. The
 * browser never leaves the page.
 */

export type FakeAuthClient = AuthClient & {
  readonly signIns: SignInState[];
  readonly signOuts: SignOutState[];
  /** Each read of the session: whether it could ask the provider again. */
  readonly sessionReads: { restore: boolean }[];
  /** Ends the session as the identity provider would. */
  endSession(end: SessionEnd): void;
};

export type FakeAuthOptions = {
  session?: SessionCheck | null;
  /** What the return of the login page reads */
  signInResult?: SignInResult | Error;
  /** What the return of the identity provider after leaving reads */
  signOutResult?: SignOutState;
  /** signIn and signOut fail, as when the identity provider is down */
  unavailable?: boolean;
};

/** The session of an account that has the profile. */
export function allowed(
  profile: UserProfile,
  userName = "Pessoa de teste",
): SessionCheck {
  return { status: "allowed", session: { profile, userName } };
}

export function fakeAuthClient(options: FakeAuthOptions = {}): FakeAuthClient {
  let session = options.session ?? null;
  const listeners = new Set<(end: SessionEnd) => void>();
  const signIns: SignInState[] = [];
  const signOuts: SignOutState[] = [];
  const sessionReads: { restore: boolean }[] = [];

  return {
    signIns,
    signOuts,
    sessionReads,

    async currentSession({ restore = true } = {}) {
      sessionReads.push({ restore });
      return session;
    },

    async signIn(state) {
      signIns.push(state);
      if (options.unavailable) {
        throw new Error("The identity provider does not answer");
      }
    },

    async completeSignIn() {
      const result = options.signInResult;
      if (result === undefined || result instanceof Error) {
        throw result ?? new Error("No sign-in in this test");
      }
      session = result.check;
      return result;
    },

    async signOut(state) {
      signOuts.push(state);
      session = null;
      if (options.unavailable) {
        throw new Error("The identity provider does not answer");
      }
    },

    async completeSignOut() {
      return options.signOutResult ?? { reason: "signed-out" };
    },

    async completeSilentSignIn() {},

    async accessToken() {
      return session?.status === "allowed" ? "token-de-teste" : null;
    },

    reportSessionEnded() {
      this.endSession("expired");
    },

    async endInactiveSession() {
      this.endSession("inactive");
    },

    endSession(end) {
      session = null;
      for (const listener of listeners) {
        listener(end);
      }
    },

    onSessionEnded(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
