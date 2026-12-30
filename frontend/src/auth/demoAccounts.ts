import type { UserProfile } from "../domain/userProfile";

/** The account of each profile, as in the realm of keycloak/realm. */
const DEMO_ACCOUNTS: Record<
  UserProfile,
  Readonly<{ username: string; name: string }>
> = {
  ADMIN: { username: "admin", name: "Marina Duarte" },
  ATTENDANT: { username: "atendente", name: "Rafael Lima" },
  STOCK_CLERK: { username: "estoquista", name: "Joana Ribeiro" },
  FINANCE: { username: "financeiro", name: "Carlos Mendes" },
};

export function demoAccountName(profile: UserProfile): string {
  return DEMO_ACCOUNTS[profile].name;
}

/**
 * What opens the four accounts of the public demonstration (ADR 0039), the
 * same as in demo/password. Whoever visits it is meant to know: it opens
 * nothing in any other environment, where the passwords are only in the
 * identity provider.
 */
const PUBLIC_PASSWORD = "pedimova-demo";

export function publicDemoAccount(profile: UserProfile) {
  return {
    username: DEMO_ACCOUNTS[profile].username,
    password: PUBLIC_PASSWORD,
  };
}
