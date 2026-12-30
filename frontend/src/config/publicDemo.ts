/**
 * Whether these screens are those of the public demonstration (ADR 0039),
 * which the build says: everybody enters with the same four accounts, the data
 * are invented and go back to the beginning every day. Anywhere else, in
 * development too, nothing of this is shown.
 */
export const PUBLIC_DEMO = import.meta.env.VITE_PUBLIC_DEMO === "on";
