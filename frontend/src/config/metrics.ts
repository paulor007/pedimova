import { supportPage } from "./supportPage";

/** The Grafana of compose.yaml, where VITE_METRICS_URL does not say another. */
const METRICS_URL = supportPage(
  import.meta.env.VITE_METRICS_URL,
  "http://localhost:3000",
);

/** The address of the panel of technical metrics (ADR 0031), if there is one. */
export function metricsUrl(base: string | null = METRICS_URL): string | null {
  return base && `${base.replace(/\/+$/, "")}/d/pedimova`;
}
