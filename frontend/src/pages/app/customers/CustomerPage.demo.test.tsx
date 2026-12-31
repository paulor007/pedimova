import { beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import type {
  CustomerDraft,
  CustomerService,
} from "../../../services/customerService";
import { ordersApi } from "../orders/fakeOrders";
import { renderScreen } from "../records/screenHarness";
import { NewCustomerPage } from "./CustomerPage";

vi.mock("../../../config/publicDemo", () => ({ PUBLIC_DEMO: true }));

beforeEach(async () => {
  await page.viewport(1280, 900);
});

it("asks for no real data in the public demonstration, and invents some", async () => {
  const notHere = () => Promise.reject(new Error("not in this test"));
  const create = vi.fn<(draft: CustomerDraft) => Promise<never>>(notHere);
  const customers: CustomerService = {
    list: notHere,
    get: notHere,
    create,
    update: notHere,
    activate: notHere,
    deactivate: notHere,
    delete: notHere,
  };
  await renderScreen({
    path: "/app/clientes/novo",
    profile: "ATTENDANT",
    services: { customers, orders: ordersApi().service },
    routes: [{ path: "clientes/novo", Component: NewCustomerPage }],
  });

  await expect
    .element(page.getByText(/^Utilize apenas dados fictícios\./))
    .toBeVisible();
  await userEvent.selectOptions(
    page.getByRole("combobox", { name: "Tipo de cliente" }),
    "Pessoa jurídica",
  );
  await userEvent.click(
    page.getByRole("button", { name: "Preencher com dados fictícios" }),
  );
  await userEvent.click(page.getByRole("button", { name: "Salvar cliente" }));

  // The form had nothing to point out, and the kind is the one chosen.
  await expect.poll(() => create.mock.calls.length).toBe(1);
  expect(create.mock.calls[0][0]).toMatchObject({
    kind: "COMPANY",
    document: expect.stringMatching(/^\d{14}$/),
    email: expect.stringMatching(/@exemplo\.com\.br$/),
  });
});
