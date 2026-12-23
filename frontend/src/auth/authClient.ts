import type { UserProfile } from "../domain/userProfile";
import type { SessionCheck } from "./session";

/** What a sign-in carries through the identity provider and back. */
export type SignInState = Readonly<{
  profile: UserProfile;
  /** Internal address to open after entering */
  returnPath: string;
}>;

/** Why the session ends, for the page that follows. */
export type SignOutState = Readonly<
  | { reason: "signed-out" }
  | { reason: "denied"; profile: UserProfile | null }
  | { reason: "inactive"; returnPath: string }
>;

export type SignInResult = Readonly<{
  check: SessionCheck;
  returnPath: string;
}>;

/** Why the session of this tab ended while it was open. */
export type SessionEnd = "expired" | "signed-out-elsewhere" | "inactive";

/**
 * The identity provider failed to answer: it is down, or the network is.
 * There is no other way in; trying again once it answers works.
 */
export class AuthUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AuthUnavailableError";
  }
}

/**
 * Entering and leaving through the identity provider (OpenID Connect,
 * authorization code with PKCE). The screens and the router use only this;
 * the tests give one of their own.
 */
export interface AuthClient {
  /**
   * The session of this tab, or null when there is none. After a reload it
   * asks the identity provider once, silently, for the session it keeps;
   * with restore false it answers only what the page already has.
   */
  currentSession(options?: { restore?: boolean }): Promise<SessionCheck | null>;

  /** Sends the browser to the login page of the profile. */
  signIn(state: SignInState): Promise<void>;

  /** Reads the answer of the login page at the return address. */
  completeSignIn(url: string): Promise<SignInResult>;

  /** Ends the session here and in the identity provider. */
  signOut(state: SignOutState): Promise<void>;

  /** Reads the answer of the identity provider after leaving. */
  completeSignOut(url: string): Promise<SignOutState>;

  /** For the hidden frame that renews the session after a reload. */
  completeSilentSignIn(url: string): Promise<void>;

  /** The access token for the APIs, renewed when about to expire. */
  accessToken(): Promise<string | null>;

  /** An API refused the token: the session is over. */
  reportSessionEnded(): void;

  /**
   * 30 minutes without interaction: ends the session of this tab and, from
   * one tab only, the session of the identity provider. The address is the
   * one to open after entering again.
   */
  endInactiveSession(returnPath: string): Promise<void>;

  /** Calls the listener when the session of this tab ends while open. */
  onSessionEnded(listener: (end: SessionEnd) => void): () => void;
}
