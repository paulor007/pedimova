import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import { ServiceError } from "../../../services/serviceCall";
import { renderScreen } from "../records/screenHarness";
import { EventPage } from "./EventPage";
import { deliveryOf, eventId, eventOf, eventsApi } from "./fakeEvents";

async function showEvent({
  api = eventsApi([eventOf(1)]),
  path = `/app/eventos/${eventId(1)}`,
} = {}) {
  const { router } = await renderScreen({
    path,
    services: { events: api.service },
    routes: [
      { path: "eventos", element: <h1>Lista de eventos</h1> },
      { path: "eventos/:id", Component: EventPage },
      { path: "pedidos/:numero", element: <h1>Um pedido</h1> },
    ],
  });
  return { api, router };
}

const heading = (name: string) => page.getByRole("heading", { name });
const processing = () =>
  page
    .getByRole("listitem")
    .elements()
    .map((item) => item.textContent);

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe("an event (T14)", () => {
  it("shows where it came from, what it says and its trace", async () => {
    const { router } = await showEvent();

    await expect.element(heading("OrderPaid")).toBeVisible();
    await expect.element(page.getByText("order-service")).toBeVisible();
    await expect
      .element(page.getByRole("region", { name: "Conteúdo do evento" }))
      .toMatchTextContent(/"customer": "\[omitido\]"/);
    await expect
      .element(page.getByRole("link", { name: /Abrir no Jaeger/ }))
      .toHaveAttribute(
        "href",
        "http://localhost:16686/trace/4bf92f3577b34da6a3ce929d0e0e4736",
      );
    await userEvent.click(page.getByRole("link", { name: "Pedido 1042" }));
    expect(router.state.location.pathname).toBe("/app/pedidos/1042");
  });

  it("copies what it says", async () => {
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue();
    await showEvent();

    await userEvent.click(page.getByRole("button", { name: "Copiar" }));

    await expect.element(page.getByText("Conteúdo copiado.")).toBeVisible();
    expect(JSON.parse(writeText.mock.calls[0][0])).toEqual(eventOf(1).content);
    writeText.mockRestore();
  });

  it("tells how each service treated it", async () => {
    await showEvent({
      api: eventsApi([
        eventOf(1, {
          deliveries: [
            deliveryOf({ queue: "a", service: "INVENTORY", status: "WAITING" }),
            deliveryOf({ queue: "b", service: "ORDERS" }),
            deliveryOf({
              queue: "c",
              status: "RETRYING",
              attempts: 1,
              reason: "MailNotSentException",
              nextTryAt: "2026-12-29T14:30:12Z",
            }),
            deliveryOf({
              queue: "d",
              status: "DEAD",
              reason: "UnheardOfException",
            }),
            deliveryOf({
              queue: "e",
              status: "DISCARDED",
              reason: "NotificationGivenUpException",
              decidedBy: "admin",
              decidedAt: "2026-12-29T14:31:00Z",
            }),
          ],
        }),
      ]),
    });

    await expect.element(heading("Processamento")).toBeVisible();
    expect(processing()).toEqual([
      "inventory-serviceAguardandoO serviço ainda não disse que tratou este evento.",
      "order-serviceProcessadoEm 29/12/2026, 11:30:02",
      "notification-serviceEm nova tentativaO servidor de e-mail não aceitou a mensagem, em 1 tentativa. A próxima é em 29/12/2026, 11:30:12.",
      "notification-serviceNa DLQErro no serviço (UnheardOfException), desde 29/12/2026, 11:30:02. Decidir o que fazer",
      "notification-serviceDescartadoDescartado por admin em 29/12/2026, 11:31:00.",
    ]);
  });

  it("follows a message that was sent back", async () => {
    const sentBack = {
      decidedBy: "admin",
      decidedAt: "2026-12-29T14:31:00Z",
    };
    const { api } = await showEvent({
      api: eventsApi([
        eventOf(1, {
          deliveries: [deliveryOf({ status: "RETRYING", ...sentBack })],
        }),
      ]),
    });
    await expect
      .poll(processing)
      .toEqual([
        "notification-serviceEm nova tentativaReprocessado por admin em 29/12/2026, 11:31:00.",
      ]);

    api.put(eventOf(1, { deliveries: [deliveryOf(sentBack)] }));
    document.dispatchEvent(new Event("visibilitychange"));

    await expect
      .poll(processing)
      .toEqual([
        "notification-serviceProcessadoEm 29/12/2026, 11:30:02Reprocessado por admin em 29/12/2026, 11:31:00.",
      ]);
  });

  it("says when it is of no order and was not traced", async () => {
    await showEvent({
      api: eventsApi([
        eventOf(1, {
          type: "PRODUCT_UPDATED",
          source: "MASTERDATA",
          orderNumber: null,
          traceId: null,
        }),
      ]),
    });

    await expect.element(heading("ProductUpdated")).toBeVisible();
    await expect
      .element(page.getByText("Este evento não foi rastreado."))
      .toBeVisible();
    expect(page.getByRole("link", { name: /Pedido/ }).elements()).toEqual([]);
  });

  it.each([`/app/eventos/${eventId(9)}`, "/app/eventos/abc"])(
    "says there is no such event at %s",
    async (path) => {
      await showEvent({ path });

      await expect
        .element(heading("Não encontramos este evento"))
        .toBeVisible();
    },
  );

  it("says when it could not be read, and reads it again", async () => {
    const api = eventsApi([eventOf(1)]);
    api.service.get.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar o evento agora.",
      ),
    );
    await showEvent({ api });

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível carregar o evento agora\./);
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));
    await expect.element(heading("OrderPaid")).toBeVisible();
  });

  it("fits a phone, with the content scrolling inside its box", async () => {
    await page.viewport(320, 800);
    await showEvent();

    await expect.element(heading("OrderPaid")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  });
});
