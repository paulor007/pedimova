import { createMemoryRouter, Link, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { BackToList } from "./BackToList";
import { useListState } from "./listReturn";

function List() {
  return (
    <Link to="/lista/1" state={useListState()}>
      Abrir
    </Link>
  );
}

function open(entry: string | { pathname: string; state: unknown }) {
  const router = createMemoryRouter(
    [
      { path: "/lista", Component: List },
      {
        path: "/lista/:id",
        element: <BackToList path="/lista">Voltar para a lista</BackToList>,
      },
    ],
    { initialEntries: [entry] },
  );
  return render(<RouterProvider router={router} />).then(() => router);
}

const back = () => page.getByRole("link", { name: "Voltar para a lista" });

describe("the way back from a record to its list", () => {
  it("brings back the filters, the order and the page", async () => {
    const router = await open("/lista?categoria=OFFICE&pagina=2");

    await userEvent.click(page.getByRole("link", { name: "Abrir" }));
    await userEvent.click(back());

    await expect
      .poll(() => router.state.location)
      .toMatchObject({
        pathname: "/lista",
        search: "?categoria=OFFICE&pagina=2",
      });
  });

  it("goes to the whole list from a link opened on its own", async () => {
    await open("/lista/1");

    await expect.element(back()).toHaveAttribute("href", "/lista");
  });

  // The state of the history can be written by any script of the page, or
  // be left there by another version: it never chooses where to go.
  it.each([
    ["another shape", { searchTyping: true }],
    ["another type", { listSearch: 7 }],
    ["nothing", null],
  ])("goes to the whole list from an entry with %s", async (_, state) => {
    await open({ pathname: "/lista/1", state });

    await expect.element(back()).toHaveAttribute("href", "/lista");
  });

  it("stays in the list whatever the entry says", async () => {
    await open({
      pathname: "/lista/1",
      state: { listSearch: "//example.com/x" },
    });

    const href = back().element().getAttribute("href");
    const target = new URL(href ?? "", window.location.href);
    expect(target.origin).toBe(window.location.origin);
    expect(target.pathname).toMatch(/^\/lista/);
  });
});
