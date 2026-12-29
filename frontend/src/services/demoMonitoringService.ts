import { serve, type DemoBackend } from "./demoBackend";
import type { MonitoringService } from "./monitoringService";

/** The demonstration has no programs to watch: there is nothing to answer. */
export function demoMonitoringService(backend: DemoBackend): MonitoringService {
  return {
    now: ({ signal } = {}) =>
      serve(
        backend,
        {
          area: "MONITORING",
          failure: "O monitoramento exige a API.",
          signal,
        },
        () => Promise.reject(new Error("The demonstration has no programs")),
      ),
  };
}
