import { expect, it } from "vitest";

import { orderTracesUrl } from "./traces";

it("asks Jaeger for the calls and events of one order, in its period", () => {
  const url = new URL(
    orderTracesUrl(
      {
        number: 1042,
        createdAt: "2026-12-28T12:00:00.123456Z",
        updatedAt: "2026-12-28T12:05:00Z",
      },
      "https://rastros.example.com/",
    ),
  );

  expect(url.origin + url.pathname).toBe("https://rastros.example.com/search");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    service: "order-service",
    tags: '{"pedimova.order.number":"1042"}',
    lookback: "custom",
    limit: "20",
    start: `${Date.parse("2026-12-28T11:59:00.123Z")}000`,
    end: `${Date.parse("2026-12-28T12:06:00Z")}000`,
  });
});
