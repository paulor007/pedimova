/** The variables of the build that the code reads (see .env.example). */
interface ImportMetaEnv {
  /** Address of the API; /api, the development server's, when unset */
  readonly VITE_API_URL?: string;
  /** The realm of the identity provider; the one of compose.yaml when unset */
  readonly VITE_AUTH_AUTHORITY?: string;
  /** The client of the screens in the realm; pedimova-web when unset */
  readonly VITE_AUTH_CLIENT_ID?: string;
  /** The Jaeger the order links to; the one of compose.yaml when unset */
  readonly VITE_TRACES_URL?: string;
  /** The Grafana of the technical metrics; the one of compose.yaml when unset */
  readonly VITE_METRICS_URL?: string;
  /** "on" in the public demonstration, and nowhere else (compose.demo.yaml) */
  readonly VITE_PUBLIC_DEMO?: string;
}
