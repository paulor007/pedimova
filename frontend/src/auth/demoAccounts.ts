import type { UserProfile } from "../domain/userProfile";

/**
 * The person of the demonstration account of each profile, as in the realm
 * of keycloak/realm. Only the names: the passwords are in the identity
 * provider, never in the screens.
 */
const DEMO_ACCOUNT_NAMES: Record<UserProfile, string> = {
  ADMIN: "Marina Duarte",
  ATTENDANT: "Rafael Lima",
  STOCK_CLERK: "Joana Ribeiro",
  FINANCE: "Carlos Mendes",
};

export function demoAccountName(profile: UserProfile): string {
  return DEMO_ACCOUNT_NAMES[profile];
}
