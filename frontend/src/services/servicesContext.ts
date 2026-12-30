import { createContext, useContext } from "react";
import type { PlatformServices } from "./platformServices";

/**
 * The services the screens use. start.tsx fills it with browserServices();
 * a test of a screen fills it with a substitute of the contracts, written in
 * the test (ADR 0002). Null means the context is missing.
 */
export const ServicesContext = createContext<PlatformServices | null>(null);

/** The services of the platform, for a screen. */
export function useServices(): PlatformServices {
  const services = useContext(ServicesContext);

  if (!services) {
    throw new Error("useServices must be used inside ServicesContext.");
  }

  return services;
}
