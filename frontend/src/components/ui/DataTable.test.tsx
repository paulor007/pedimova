import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { DataTable, type Column, type SortState } from "./DataTable";

type Order = { id: string; customer: string; totalCents: number };

const ORDERS: Order[] = [
  { id: "1042", customer: "Empório Serra Azul Ltda", totalCents: 188830 },
  { id: "1041", customer: "Ana Beatriz Souza", totalCents: 22250 },
];

const COLUMNS: Column<Order>[] = [
  {
    id: "id",
    header: "Pedido",
    cell: (o) => `#${o.id}`,
    sortValue: (o) => o.id,
  },
  { id: "customer", header: "Cliente", cell: (o) => o.customer },
  {
    id: "total",
    header: "Total",
    cell: (o) => o.totalCents,
    align: "end",
    sortValue: (o) => o.totalCents,
  },
];

function OrderDetail() {
  return <h1>Pedido {useParams().id}</h1>;
}

/** The table inside a router, as on the screen: rows link to /pedidos/:id. */
async function showOrders(
  sort: SortState = { columnId: "id", direction: "asc" },
) {
  const onSortChange = vi.fn();
  const router = createMemoryRouter(
    [
      {
        path: "/pedidos",
        element: (
          <DataTable
            caption="Pedidos"
            columns={COLUMNS}
            rows={ORDERS}
            getRowKey={(o) => o.id}
            getRowHref={(o) => `/pedidos/${o.id}`}
            sort={sort}
            onSortChange={onSortChange}
          />
        ),
      },
      { path: "/pedidos/:id", element: <OrderDetail /> },
    ],
    { initialEntries: ["/pedidos"] },
  );

  await render(<RouterProvider router={router} />);
  return { onSortChange, router };
}

const header = (name: string) => page.getByRole("columnheader", { name });

describe("the table of a list", () => {
  it("is named by its caption", async () => {
    await showOrders();

    await expect
      .element(page.getByRole("table", { name: "Pedidos" }))
      .toBeVisible();
  });

  it("marks the sorted column and only that one", async () => {
    await showOrders({ columnId: "total", direction: "desc" });

    await expect
      .element(header("Total"))
      .toHaveAttribute("aria-sort", "descending");
    await expect.element(header("Pedido")).not.toHaveAttribute("aria-sort");
  });

  it("turns the order of the sorted column, and starts others ascending", async () => {
    const { onSortChange } = await showOrders();

    await userEvent.click(page.getByRole("button", { name: "Pedido" }));
    await userEvent.click(page.getByRole("button", { name: "Total" }));

    expect(onSortChange.mock.calls).toEqual([
      [{ columnId: "id", direction: "desc" }],
      [{ columnId: "total", direction: "asc" }],
    ]);
  });

  it("offers no sorting where the column has no value to sort by", async () => {
    await showOrders();

    await expect
      .element(header("Cliente").getByRole("button"))
      .not.toBeInTheDocument();
  });

  it("opens the order from any cell of its row", async () => {
    const { router } = await showOrders();

    await userEvent.click(
      page.getByRole("cell", { name: "Ana Beatriz Souza" }),
    );

    await expect
      .element(page.getByRole("heading", { name: "Pedido 1041" }))
      .toBeVisible();
    expect(router.state.location.pathname).toBe("/pedidos/1041");
  });

  it("stays on the list while text of the row is selected", async () => {
    const { router } = await showOrders();
    const cell = page
      .getByRole("cell", { name: "Ana Beatriz Souza" })
      .element();

    // A drag that selects text ends in a click; the selection is still there.
    window.getSelection()?.selectAllChildren(cell);
    cell.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(router.state.location.pathname).toBe("/pedidos");
  });
});
