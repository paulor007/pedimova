/** The variables of the build that the code reads (see .env.example). */
interface ImportMetaEnv {
  /** Address of the API; /api, the development server's, when unset */
  readonly VITE_API_URL?: string;
}
