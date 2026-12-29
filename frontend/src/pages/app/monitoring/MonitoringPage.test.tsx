import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import { ServiceError } from "../../../services/serviceCall";
import { LAB_CODE } from "../lab/fakeLab";
import { renderScreen } from "../records/screenHarness";
import {
  circuitOf,
  healthOf,
  monitoringApi,
  programOf,
  queueOf,
} from "./fakeMonitoring";
import { MonitoringPage } from "./MonitoringPage";

async function showMonitoring(health = healthOf()) {
  const api = monitoringApi(health);
  const { router } = await renderScreen({
    path: "/app/monitoramento",
    services: { monitoring: api },
    routes: [
      { path: "monitoramento", Component: MonitoringPage },
      { path: "eventos", element: <h1>Os eventos</h1> },
    ],
  });
  return { api, router };
}

/** Coming back to the page reads everything again, without the wait. */
const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));

const cards = () =>
  page
    .getByRole("region", { name: "Serviços" })
    .getByRole("listitem")
    .elements()
    .map((card) => card.textContent);
const circuits = () => page.getByRole("region", { name: "Circuit breakers" });
const queues = () => page.getByRole("region", { name: "Filas de mensagens" });
const summary = () => page.getByRole("status");

beforeEach(async () => {
  await page.viewport(1440, 900);
});

describe("the monitoring of the platform (T15)", () => {
  it("shows every program, and that all is well", async () => {
    await showMonitoring();

    await expect
      .element(summary())
      .toHaveTextContent("Todos os serviços estão no ar.");
    expect(cards()).toEqual(
      [
        "gatewayNo arPorta de entrada das telas",
        "masterdata-serviceNo arClientes e produtos",
        "inventory-serviceNo arEstoque",
        "order-serviceNo arPedidos",
        "payment-serviceNo arPagamentos",
        "payment-providerNo arProvedor simulado",
        "notification-serviceNo arE-mails ao cliente",
        "ops-serviceNo arEventos e monitoramento",
      ].map((card) => `${card}Tempo de resposta47 msTaxa de erro0%`),
    );
    await expect.element(page.getByText("Atualizado agora")).toBeVisible();
  });

  it("says first which ones are out, and which are slow", async () => {
    await showMonitoring(
      healthOf({
        programs: [
          programOf("INVENTORY", { status: "DOWN", answerMs: null }),
          programOf("PAYMENTS", { status: "DOWN", answerMs: null }),
          programOf("ORDERS", {
            status: "SLOW",
            calls: { count: 40, errorRate: 0.125, p95Ms: 2340 },
          }),
        ],
      }),
    );

    await expect
      .element(summary())
      .toHaveTextContent(
        "Fora do ar: inventory-service e payment-service. Lento: order-service.",
      );
    expect(cards()[2]).toContain("inventory-serviceFora do ar");
    expect(cards()[3]).toBe(
      "order-serviceLentoPedidosTempo de resposta2,3 sTaxa de erro12,5%",
    );
  });

  // Nobody called it, nobody knows, and all is well are three different things.
  it("does not make up a number it does not have", async () => {
    await showMonitoring(
      healthOf({
        programs: [
          programOf("GATEWAY", { calls: null }),
          programOf("OPS", { calls: { count: 0, errorRate: 0, p95Ms: null } }),
        ],
        queues: null,
      }),
    );

    await expect.element(page.getByText("Sem medidas agora.")).toBeVisible();
    expect(cards()[7]).toContain("Nenhuma chamada nos últimos 5 minutos.");
    await expect
      .element(queues())
      .toMatchTextContent(/Não foi possível medir as filas agora\./);
  });

  // RN28: the one of the lab may be open, and nobody else notices.
  it("tells the circuit of a session of the lab from the one of everybody", async () => {
    await showMonitoring(
      healthOf({
        circuits: [
          circuitOf(),
          circuitOf({ session: LAB_CODE, state: "OPEN", failures: 5 }),
        ],
      }),
    );
    const lines = circuits().getByRole("listitem");

    await expect
      .element(lines.nth(0))
      .toMatchTextContent(/^payment-service →para payment-providerFechado/);
    await expect
      .element(lines.nth(1))
      .toMatchTextContent(/payment-provider \(sessão lab-7F3K\)Aberto/);
    await expect
      .element(circuits())
      .toMatchTextContent(/Se ele abrir, os outros pedidos não são afetados\./);
  });

  it("shows how each circuit is, and what that means", async () => {
    await showMonitoring(
      healthOf({
        circuits: [
          circuitOf({ state: "OPEN", failures: 6 }),
          circuitOf({ origin: "ORDERS", destination: "MASTERDATA", calls: 1 }),
          circuitOf({ destination: "OPS", state: "HALF_OPEN", calls: 0 }),
          circuitOf({ destination: "GATEWAY", state: null }),
        ],
      }),
    );

    await expect.element(circuits()).toBeVisible();
    expect(
      circuits()
        .getByRole("listitem")
        .elements()
        .map((line) => line.textContent),
    ).toEqual([
      "payment-service →para payment-providerAbertoAs chamadas estão bloqueadas por alguns segundos. 6 falhas nas últimas 10 chamadas.",
      "order-service →para masterdata-serviceFechadoAs chamadas passam normalmente. Nenhuma falha na última chamada.",
      "payment-service →para ops-serviceSemiabertoAs próximas chamadas testam se o outro lado voltou. Nenhuma chamada recente.",
      "payment-service →para gatewaySem respostaO serviço de origem não disse como ele está.",
    ]);
  });

  it("counts the messages of each queue, and leads to the ones that failed", async () => {
    const { router } = await showMonitoring(
      healthOf({
        queues: [
          queueOf({ ready: 4, processing: 1, retrying: 5, dead: 2 }),
          queueOf({
            queue: "inventory.orders",
            service: "INVENTORY",
            ready: 12,
            readers: 0,
          }),
        ],
      }),
    );

    await expect.element(queues()).toBeVisible();
    expect(
      queues()
        .getByRole("listitem")
        .elements()
        .map((line) => line.textContent),
    ).toEqual([
      "notifications.ordersLida pelo notification-serviceProntas4Em processamento1Em nova tentativa5Na DLQ2",
      "inventory.ordersLida pelo inventory-service, que não está lendo agoraProntas12Em processamento0Em nova tentativa0Na DLQ0",
    ]);

    await userEvent.click(
      page.getByRole("link", { name: /^2 na DLQ de notifications.orders/ }),
    );
    expect(router.state.location.pathname).toBe("/app/eventos");
  });

  it("opens Grafana and Jaeger apart", async () => {
    await showMonitoring();

    for (const [name, address] of [
      ["Abrir no Grafana", "http://localhost:3000/d/pedimova"],
      ["Abrir no Jaeger", "http://localhost:16686/search"],
    ] as const) {
      const link = page.getByRole("link", { name: new RegExp(name) });
      await expect.element(link).toHaveAttribute("href", address);
      await expect.element(link).toHaveAttribute("target", "_blank");
    }
  });

  it("keeps itself up to date, and the last answer when it cannot", async () => {
    const { api } = await showMonitoring();
    await expect.element(summary()).toBeVisible();

    api.now.mockResolvedValue(
      healthOf({ programs: [programOf("ORDERS", { status: "DOWN" })] }),
    );
    comeBack();
    await expect
      .element(summary())
      .toHaveTextContent("Fora do ar: order-service.");

    api.now.mockRejectedValue(new ServiceError("UNAVAILABLE", "Sem resposta."));
    comeBack();
    await expect
      .element(page.getByText(/Sem atualização agora; os dados são de/))
      .toBeVisible();
    await expect
      .element(summary())
      .toHaveTextContent("Fora do ar: order-service.");
  });

  it("offers to try again when the first answer does not come", async () => {
    const api = monitoringApi();
    api.now.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível consultar a plataforma agora.",
      ),
    );
    await renderScreen({
      path: "/app/monitoramento",
      services: { monitoring: api },
      routes: [{ path: "monitoramento", Component: MonitoringPage }],
    });

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível consultar a plataforma agora\./);
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));
    await expect.element(summary()).toBeVisible();
  });

  it.each([360, 768, 1280])("fits in %i pixels", async (width) => {
    await page.viewport(width, 800);
    await showMonitoring(
      healthOf({
        programs: [
          programOf("NOTIFICATIONS", { status: "DOWN" }),
          programOf("PAYMENT_PROVIDER", {
            calls: { count: 9000, errorRate: 0.0123, p95Ms: 12_345 },
          }),
        ],
        queues: [queueOf({ ready: 12_345, retrying: 999, dead: 88 })],
      }),
    );

    await expect.element(summary()).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  });
});
