import { expect, it } from "vitest";

import { metricsUrl } from "./metrics";
import { tracesUrl } from "./traces";

it("opens the panel of the technical metrics, wherever Grafana is", () => {
  expect(metricsUrl()).toBe("http://localhost:3000/d/pedimova");
  expect(metricsUrl("https://metricas.example.com/")).toBe(
    "https://metricas.example.com/d/pedimova",
  );
});

it("opens the search of Jaeger, wherever it is", () => {
  expect(tracesUrl()).toBe("http://localhost:16686/search");
  expect(tracesUrl("https://rastros.example.com/")).toBe(
    "https://rastros.example.com/search",
  );
});
