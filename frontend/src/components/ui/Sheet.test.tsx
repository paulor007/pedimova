import { useState } from "react";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { Sheet } from "./Sheet";

/** A parent that owns `open`, as the list screens do on phones. */
function Filters() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Filtros
      </button>
      <Sheet
        open={open}
        title="Filtrar pedidos"
        footer={<button type="button">Aplicar</button>}
        onClose={() => setOpen(false)}
      >
        <p>Situação do pedido</p>
      </Sheet>
    </>
  );
}

/** Renders the parent and opens the panel, as a person would. */
async function openFilters() {
  await render(<Filters />);
  await userEvent.click(page.getByRole("button", { name: "Filtros" }));

  const sheet = page.getByRole("dialog", { name: "Filtrar pedidos" });
  await expect.element(sheet).toBeVisible();
  return sheet;
}

describe("the panel of filters", () => {
  it("opens as a modal named by its title", async () => {
    const sheet = await openFilters();

    expect(sheet.element().matches(":modal")).toBe(true);
  });

  it("closes on Escape", async () => {
    const sheet = await openFilters();

    await userEvent.keyboard("{Escape}");

    await expect.element(sheet).not.toBeInTheDocument();
  });

  it("closes with the button Fechar", async () => {
    const sheet = await openFilters();

    await userEvent.click(page.getByRole("button", { name: "Fechar" }));

    await expect.element(sheet).not.toBeInTheDocument();
  });

  it("closes on a tap on the dark area above it", async () => {
    const sheet = await openFilters();

    // Above the panel, still on the page: the tap lands on the backdrop.
    await userEvent.click(sheet, { position: { x: 20, y: -40 } });

    await expect.element(sheet).not.toBeInTheDocument();
  });

  it("stays open on a tap inside it", async () => {
    const sheet = await openFilters();

    await userEvent.click(page.getByText("Situação do pedido"));

    await expect.element(sheet).toBeVisible();
  });
});
