import { expect, it } from "vitest";

import { metricsUrl } from "./metrics";
import { supportPage } from "./supportPage";
import { orderTracesUrl, tracesUrl, traceUrl } from "./traces";

it("is the page of compose.yaml when the build says nothing", () => {
  for (const nothing of [undefined, "", " "]) {
    expect(supportPage(nothing, "http://localhost:3000")).toBe(
      "http://localhost:3000",
    );
  }
});

it("is the page the build names", () => {
  expect(
    supportPage(" https://metricas.example.com ", "http://localhost:3000"),
  ).toBe("https://metricas.example.com");
});

it("is none when the build turns it off, and no address leads to it", () => {
  const none = supportPage("off", "http://localhost:3000");
  const order = {
    number: 1001,
    createdAt: "2026-12-28T12:00:00Z",
    updatedAt: "2026-12-28T12:05:00Z",
  };

  expect(none).toBeNull();
  expect(metricsUrl(none)).toBeNull();
  expect(tracesUrl(none)).toBeNull();
  expect(traceUrl("4bf92f3577b34da6a3ce929d0e0e4736", none)).toBeNull();
  expect(orderTracesUrl(order, none)).toBeNull();
});
