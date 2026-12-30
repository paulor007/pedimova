/** Where the identity provider is, and who the application is to it. */
export type AuthConfig = Readonly<{
  /** The realm, as in http://localhost:8180/realms/pedimova */
  authority: string;
  /** The public client of the screens in the realm */
  clientId: string;
  /** The address of the screens, for the return addresses */
  appOrigin: string;
}>;

/** The realm of compose.yaml (keycloak/README.md). */
export const DEFAULT_AUTHORITY = "http://localhost:8180/realms/pedimova";

export const DEFAULT_CLIENT_ID = "pedimova-web";

/** Return addresses the realm accepts for the client (keycloak/realm). */
export const SIGN_IN_RETURN_PATH = "/entrar/retorno";
export const SILENT_RETURN_PATH = "/entrar/silencioso";
export const SIGN_OUT_RETURN_PATH = "/sair/retorno";

/**
 * The settings of this build: VITE_AUTH_AUTHORITY and VITE_AUTH_CLIENT_ID. An
 * authority that is only a path, as in /realms/pedimova, is at the address of
 * the screens: in production Keycloak is behind the same door (ADR 0037), and
 * one build serves any address.
 */
export function authConfig(
  env: Readonly<{
    VITE_AUTH_AUTHORITY?: string;
    VITE_AUTH_CLIENT_ID?: string;
  }> = import.meta.env,
  appOrigin: string = window.location.origin,
): AuthConfig {
  const authority = env.VITE_AUTH_AUTHORITY?.trim() || DEFAULT_AUTHORITY;
  return {
    authority: new URL(authority, appOrigin).href.replace(/\/+$/, ""),
    clientId: env.VITE_AUTH_CLIENT_ID?.trim() || DEFAULT_CLIENT_ID,
    appOrigin,
  };
}
