/** The Grafana of compose.yaml, where VITE_METRICS_URL does not say another. */
const METRICS_URL =
  import.meta.env.VITE_METRICS_URL?.trim() || "http://localhost:3000";

/** The address of the panel of technical metrics (ADR 0031). */
export function metricsUrl(base: string = METRICS_URL): string {
  return `${base.replace(/\/+$/, "")}/d/pedimova`;
}
