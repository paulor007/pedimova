import type { PlatformHealth } from "../domain/monitoring";
import type { CallOptions } from "./serviceCall";

/** How the platform is (RF29), for whoever takes care of it. */
export type MonitoringService = Readonly<{
  /** It answers also when half of the platform does not */
  now: (options?: CallOptions) => Promise<PlatformHealth>;
}>;
