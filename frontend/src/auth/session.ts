import {
  isUserProfile,
  USER_PROFILES,
  type UserProfile,
} from "../domain/userProfile";

/**
 * Who is signed in, as the screens see it. The profile is always one that
 * the account has in the identity provider (ADR 0014): choosing a profile on
 * the access page only says which one to enter with, and grants nothing.
 */
export type Session = Readonly<{
  profile: UserProfile;
  /** Name of the person of the account, from the ID token */
  userName: string;
}>;

/**
 * The state of the session of this tab:
 *
 * - allowed: the account has the profile in use;
 * - denied: the account does not have the profile chosen, or has none of
 *   the four; `profile` is the one chosen, when there was a choice. An
 *   account with more than one profile is denied with no profile;
 * - expired: there was a session, and it could not be renewed;
 * - inactive: 30 minutes passed without interaction of the person, in any
 *   tab of this browser (ADR 0015).
 */
export type SessionCheck =
  | Readonly<{ status: "allowed"; session: Session }>
  | Readonly<{ status: "denied"; profile: UserProfile | null }>
  | Readonly<{ status: "expired" }>
  | Readonly<{ status: "inactive" }>;

/** The claims of an ID token, as the identity provider wrote them. */
export type IdTokenClaims = Readonly<Record<string, unknown>>;

/**
 * The profiles of an ID token: the realm roles of the account that are one
 * of the four, in the perfis claim. Anything else in the token is ignored.
 */
export function profilesOf(claims: IdTokenClaims): UserProfile[] {
  const roles = claims.perfis;

  if (!Array.isArray(roles)) {
    return [];
  }

  return USER_PROFILES.filter((profile) => roles.includes(profile));
}

/** The name to show for the account. */
function userNameOf(claims: IdTokenClaims): string {
  for (const claim of ["name", "preferred_username"]) {
    const value = claims[claim];

    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }

  return "Usuário";
}

/**
 * The session of an account for the profile chosen: allowed only when the
 * account has that profile. Without a choice, as in a tab restored from the
 * session of the identity provider, the profile of the account.
 */
export function checkSession(
  claims: IdTokenClaims,
  chosen: UserProfile | null,
): SessionCheck {
  const profiles = profilesOf(claims);

  // An account has exactly one profile (ADR 0014). With more, the screens
  // would show one while the API, which then grants nothing, refuses all.
  if (profiles.length > 1) {
    return { status: "denied", profile: null };
  }

  const profile = chosen ?? profiles[0] ?? null;

  if (profile === null || !profiles.includes(profile)) {
    return { status: "denied", profile: chosen };
  }

  return {
    status: "allowed",
    session: { profile, userName: userNameOf(claims) },
  };
}

/** Name of each profile in the address of the login page, for its theme. */
export const PROFILE_SLUG: Record<UserProfile, string> = {
  ADMIN: "administrador",
  ATTENDANT: "atendente",
  STOCK_CLERK: "estoquista",
  FINANCE: "financeiro",
};

/** Key, in the storage of this tab, of the profile chosen. */
export const CHOSEN_PROFILE_KEY = "pedimova:perfil-escolhido";

/**
 * The profile chosen in this tab, or null. It is only a choice: every read
 * checks it again against the profiles of the token, so changing it in the
 * browser gains nothing.
 */
export function readChosenProfile(): UserProfile | null {
  try {
    const value = window.sessionStorage.getItem(CHOSEN_PROFILE_KEY);
    return isUserProfile(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeChosenProfile(profile: UserProfile): void {
  try {
    window.sessionStorage.setItem(CHOSEN_PROFILE_KEY, profile);
  } catch {
    // Without storage, a reload asks for the profile again.
  }
}

export function clearChosenProfile(): void {
  try {
    window.sessionStorage.removeItem(CHOSEN_PROFILE_KEY);
  } catch {
    // Nothing to remove when storage is blocked.
  }
}
