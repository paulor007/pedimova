import { call, type HttpClient } from "./httpClient";
import type { MonitoringService } from "./monitoringService";
import type { MonitoringModel } from "./opsApi";

/** The ops service, which asks each program how it is, over HTTP. */
export function httpMonitoringService(client: HttpClient): MonitoringService {
  return {
    now: async ({ signal } = {}) => {
      const { body } = await call<MonitoringModel>(
        client,
        { method: "GET", path: "/ops/monitoring", signal },
        200,
        { unavailable: "Não foi possível consultar a plataforma agora." },
      );
      return body;
    },
  };
}
