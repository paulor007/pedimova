import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import { ServiceError } from "../../../services/serviceCall";
import { ANOTHER_LAB_CODE, LAB_CODE } from "../lab/fakeLab";
import { renderScreen } from "../records/screenHarness";
import { EventsPage } from "./EventsPage";
import { deadOf, deliveryOf, eventId, eventOf, eventsApi } from "./fakeEvents";

const PAID = eventOf(1);
const SHIPPED = eventOf(2, {
  type: "ORDER_SHIPPED",
  orderNumber: 1039,
  deliveries: [
    deliveryOf({ queue: "inventory.orders", service: "INVENTORY" }),
    deliveryOf({ status: "DEAD", attempts: 5 }),
  ],
});
const PRODUCT = eventOf(3, {
  type: "PRODUCT_CREATED",
  source: "MASTERDATA",
  orderNumber: null,
  deliveries: [
    deliveryOf({
      queue: "inventory.products",
      service: "INVENTORY",
      status: "WAITING",
    }),
  ],
});

async function showEvents({
  api = eventsApi([PAID, SHIPPED, PRODUCT]),
  path = "/app/eventos",
} = {}) {
  const { router } = await renderScreen({
    path,
    services: { events: api.service },
    routes: [
      { path: "eventos", Component: EventsPage },
      { path: "eventos/:id", element: <h1>Um evento</h1> },
      { path: "pedidos/:numero", element: <h1>Um pedido</h1> },
    ],
  });
  return { api, router };
}

/** Coming back to the page reads everything again, without the wait. */
const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));

const table = () => page.getByRole("table", { name: "Eventos" });
const rows = () =>
  table()
    .getByRole("row")
    .elements()
    .slice(1)
    .map((row) => row.textContent);
const failed = () => page.getByRole("region", { name: "Mensagens com falha" });
const dialog = () => page.getByRole("dialog");

beforeEach(async () => {
  await page.viewport(1440, 900);
});

describe("the trail of the events (T14)", () => {
  it("shows the last to happen first, and how each service stands", async () => {
    const { router } = await showEvents();

    await expect.element(table()).toBeVisible();
    expect(rows()).toEqual([
      "ProductCreatedmasterdata-service—29/12/2026, 11:30:03inventory-serviceAguardando",
      "OrderShippedorder-servicePedido 103929/12/2026, 11:30:02inventory-serviceProcessadonotification-serviceNa DLQ",
      "OrderPaidorder-servicePedido 104229/12/2026, 11:30:01notification-serviceProcessado",
    ]);
    await expect.element(page.getByText("Atualizado agora")).toBeVisible();

    await userEvent.click(page.getByRole("link", { name: "OrderPaid" }));
    expect(router.state.location.pathname).toBe(`/app/eventos/${eventId(1)}`);
  });

  it("is filtered by the order, the event and the situation", async () => {
    const { api, router } = await showEvents();
    await expect.element(table()).toBeVisible();

    await userEvent.fill(
      page.getByRole("searchbox", { name: "Número do pedido" }),
      "#1039",
    );
    await expect.poll(rows).toHaveLength(1);
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Evento" }),
      "OrderShipped",
    );
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Situação" }),
      "Na DLQ",
    );

    await expect
      .poll(() => api.service.list.mock.lastCall?.[0])
      .toEqual({
        orderNumber: 1039,
        type: "ORDER_SHIPPED",
        status: "DEAD",
        page: 1,
      });
    expect(router.state.location.search).toBe(
      "?pedido=1039&tipo=ORDER_SHIPPED&situacao=DEAD",
    );

    await userEvent.click(page.getByRole("button", { name: "Limpar filtros" }));
    await expect.poll(rows).toHaveLength(3);
    expect(router.state.location.search).toBe("");
    await expect
      .element(page.getByRole("searchbox", { name: "Número do pedido" }))
      .toHaveValue("");
  });

  it("opens with the filters of the address, and ignores what it does not know", async () => {
    const { api } = await showEvents({
      path: "/app/eventos?pedido=1042&tipo=ORDER_PAINTED&situacao=LOST",
    });

    await expect.poll(rows).toHaveLength(1);
    expect(api.service.list.mock.lastCall?.[0]).toEqual({
      orderNumber: 1042,
      page: 1,
    });
  });

  it("shows a new event by itself", async () => {
    const { api } = await showEvents();
    await expect.poll(rows).toHaveLength(3);

    api.put(eventOf(4, { type: "ORDER_DELIVERED" }));
    comeBack();

    await expect.poll(() => rows()[0]).toMatch(/^OrderDelivered/);
  });

  it("goes from page to page", async () => {
    const { router } = await showEvents({
      api: eventsApi(Array.from({ length: 23 }, (_, n) => eventOf(n))),
    });

    await expect
      .element(page.getByText("Mostrando 1–20 de 23 eventos"))
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: /Próxima/ }));
    await expect.poll(rows).toHaveLength(3);
    expect(router.state.location.search).toBe("?pagina=2");
  });

  it("says when there is none, and when none was found", async () => {
    await showEvents({ api: eventsApi() });

    await expect
      .element(page.getByText("Nenhum evento ainda", { exact: true }))
      .toBeVisible();
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Situação" }),
      "Descartado",
    );
    await expect
      .element(
        page.getByText("Nenhum resultado para esses filtros", { exact: true }),
      )
      .toBeVisible();
  });

  it("says when it could not be loaded, and keeps the messages that failed", async () => {
    const api = eventsApi([PAID], [deadOf(2)]);
    api.service.list.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar os eventos agora.",
      ),
    );
    await showEvents({ api });

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível carregar os eventos agora\./);
    await expect.element(failed().getByText(/OrderShipped/)).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));
    await expect.element(table()).toBeVisible();
  });

  it("becomes cards on a phone", async () => {
    await page.viewport(375, 800);
    await showEvents();

    await expect
      .element(
        page
          .getByRole("list", { name: "Eventos" })
          .getByRole("link", { name: /OrderShipped/ }),
      )
      .toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(375);
  });

  it("keeps the filters and the page buttons inside the narrowest phone's card", async () => {
    await page.viewport(320, 800);
    await showEvents({
      api: eventsApi(Array.from({ length: 23 }, (_, n) => eventOf(n))),
    });

    const pages = page.getByRole("navigation", { name: "Paginação" });
    await expect.element(pages).toBeVisible();
    const card = pages.element().parentElement!;
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  });
});

describe("the messages that failed (RF28)", () => {
  it("say what they are, why they failed and since when", async () => {
    const { router } = await showEvents({ api: eventsApi([], [deadOf(2)]) });

    await expect
      .element(failed().getByRole("listitem"))
      .toMatchTextContent(
        /OrderShipped do Pedido 1039Falha ao enviar o e-mail, em 5 tentativas, no notification-service\.Desde 29\/12\/2026, 11:12 · Ver o evento/,
      );
    await userEvent.click(page.getByRole("link", { name: "Ver o evento" }));
    expect(router.state.location.pathname).toBe(`/app/eventos/${eventId(2)}`);
  });

  // RN30: whoever made it decides, while the session is open.
  it("of the lab are only of the session that made them", async () => {
    await showEvents({
      api: eventsApi(
        [],
        [
          deadOf(2, { labSession: LAB_CODE }),
          deadOf(3, {
            orderNumber: 1040,
            labSession: ANOTHER_LAB_CODE,
            reserved: true,
          }),
        ],
      ),
    });
    const line = (index: number) => failed().getByRole("listitem").nth(index);

    await expect
      .element(line(0))
      .toMatchTextContent(/OrderShipped do Pedido 1039 Laboratório/);
    expect(line(0).getByRole("button").elements()).toHaveLength(2);
    await expect
      .element(line(1))
      .toMatchTextContent(
        /Pedido 1040 Laboratório.*Da sessão lab-K2P9, que está aberta em outro navegador: só ela decide\./,
      );
    expect(line(1).getByRole("button").elements()).toEqual([]);
  });

  it("say that there is none", async () => {
    await showEvents();

    await expect
      .element(page.getByText("Nenhuma mensagem com falha agora."))
      .toBeVisible();
  });

  it("go back to their service after a yes", async () => {
    const { api } = await showEvents({
      api: eventsApi([], [deadOf(2), deadOf(3, { orderNumber: 1040 })]),
    });

    await userEvent.click(
      page.getByRole("button", {
        name: "Reprocessar OrderShipped do pedido 1039",
      }),
    );
    await expect.element(dialog()).toMatchTextContent(/Se o motivo da falha/);
    expect(api.service.sendBack).not.toHaveBeenCalled();
    await userEvent.click(
      dialog().getByRole("button", { name: "Reprocessar" }),
    );

    await expect
      .element(page.getByText("Mensagem devolvida ao notification-service."))
      .toBeVisible();
    expect(api.service.sendBack.mock.calls[0][0]).toMatchObject({
      queue: "notifications.orders",
      key: eventId(2),
    });
    await expect
      .poll(() => failed().getByRole("listitem").elements().length)
      .toBe(1);
    expect(document.activeElement).toBe(failed().element());
    expect(api.service.discard).not.toHaveBeenCalled();
  });

  it("are discarded only after a yes that says what is lost", async () => {
    const { api } = await showEvents({ api: eventsApi([], [deadOf(2)]) });
    const discard = page.getByRole("button", {
      name: "Descartar OrderShipped do pedido 1039",
    });

    await userEvent.click(discard);
    await expect
      .element(dialog())
      .toMatchTextContent(
        /não pode ser recuperada\. O cliente não recebe este e-mail\./,
      );
    await userEvent.click(
      dialog().getByRole("button", { name: "Manter na DLQ" }),
    );
    expect(api.service.discard).not.toHaveBeenCalled();

    await userEvent.click(discard);
    await userEvent.click(
      dialog().getByRole("button", { name: "Descartar mensagem" }),
    );
    await expect.element(page.getByText("Mensagem descartada.")).toBeVisible();
    await expect
      .element(page.getByText("Nenhuma mensagem com falha agora."))
      .toBeVisible();
    expect(api.service.sendBack).not.toHaveBeenCalled();
  });

  it("stay, with the reason in the window, when the decision fails", async () => {
    const api = eventsApi([], [deadOf(2)]);
    api.service.sendBack.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível reprocessar agora. A mensagem continua na DLQ.",
      ),
    );
    await showEvents({ api });

    await userEvent.click(page.getByRole("button", { name: /^Reprocessar/ }));
    await userEvent.click(
      dialog().getByRole("button", { name: "Reprocessar" }),
    );

    await expect
      .element(dialog().getByRole("alert"))
      .toMatchTextContent(/A mensagem continua na DLQ/);
    await expect.element(dialog()).toBeVisible();
  });

  it("say when someone else decided first", async () => {
    const { api } = await showEvents({ api: eventsApi([], [deadOf(2)]) });

    await userEvent.click(page.getByRole("button", { name: /^Descartar/ }));
    api.decide(eventId(2));
    await userEvent.click(
      dialog().getByRole("button", { name: "Descartar mensagem" }),
    );

    await expect
      .element(page.getByText(/já foi reprocessada ou descartada/))
      .toBeVisible();
    await expect
      .element(page.getByText("Nenhuma mensagem com falha agora."))
      .toBeVisible();
  });

  it("show what is known of a message that is no event", async () => {
    await showEvents({
      api: eventsApi(
        [],
        [
          deadOf(2, {
            key: "body-1",
            service: "ORDERS",
            queue: "orders.stock",
            eventId: null,
            type: null,
            orderNumber: null,
            diedAt: null,
            reason: "StreamReadException",
            attempts: null,
          }),
        ],
      ),
    });

    await expect
      .element(failed().getByRole("listitem"))
      .toMatchTextContent(
        /^Mensagem sem tipoO conteúdo da mensagem não pôde ser lido, no order-service\./,
      );
    expect(page.getByRole("link", { name: "Ver o evento" }).elements()).toEqual(
      [],
    );
    await userEvent.click(
      page.getByRole("button", { name: "Descartar Mensagem sem tipo" }),
    );
    await expect
      .element(dialog())
      .toMatchTextContent(/O que ela mudaria nesse serviço não acontece\./);
  });
});
