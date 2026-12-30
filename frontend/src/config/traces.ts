import type { IsoDateTime } from "../domain/common";
import { supportPage } from "./supportPage";

/** The Jaeger of compose.yaml, where VITE_TRACES_URL does not say another. */
const TRACES_URL = supportPage(
  import.meta.env.VITE_TRACES_URL,
  "http://localhost:16686",
);

/** The address where Jaeger shows one trace, by its id, if there is a Jaeger. */
export function traceUrl(
  traceId: string,
  base: string | null = TRACES_URL,
): string | null {
  return base && `${base.replace(/\/+$/, "")}/trace/${traceId}`;
}

/** The address where Jaeger lets one look for any trace. */
export function tracesUrl(base: string | null = TRACES_URL): string | null {
  return base && `${base.replace(/\/+$/, "")}/search`;
}

/** Around the first and the last change: the calls start a little before. */
const MARGIN_MS = 60_000;

/**
 * The address where Jaeger shows what an order went through: the calls and
 * the events that carry its number (ADR 0024). Jaeger asks for the period,
 * in microseconds.
 */
export function orderTracesUrl(
  order: Readonly<{
    number: number;
    createdAt: IsoDateTime;
    updatedAt: IsoDateTime;
  }>,
  base: string | null = TRACES_URL,
): string | null {
  if (base === null) return null;
  const query = new URLSearchParams({
    service: "order-service",
    tags: JSON.stringify({ "pedimova.order.number": String(order.number) }),
    lookback: "custom",
    limit: "20",
    start: String((Date.parse(order.createdAt) - MARGIN_MS) * 1000),
    end: String((Date.parse(order.updatedAt) + MARGIN_MS) * 1000),
  });
  return `${base.replace(/\/+$/, "")}/search?${query}`;
}
