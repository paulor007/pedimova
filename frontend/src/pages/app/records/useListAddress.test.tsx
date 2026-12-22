import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { deferred } from "./screenHarness";
import { type ListAddress, useListAddress } from "./useListAddress";

type Filters = ListAddress & Readonly<{ color: string; size: string }>;

function read(params: URLSearchParams): Filters {
  return {
    search: params.get("busca") ?? "",
    page: Number(params.get("pagina") ?? "1"),
    color: params.get("cor") ?? "",
    size: params.get("tamanho") ?? "",
  };
}

function write(filters: Filters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.color) params.set("cor", filters.color);
  if (filters.size) params.set("tamanho", filters.size);
  return params;
}

function Filters() {
  const { filters, update } = useListAddress(read, write);
  return (
    <>
      <button type="button" onClick={() => update({ color: "azul" })}>
        Azul
      </button>
      <button type="button" onClick={() => update({ size: "grande" })}>
        Grande
      </button>
      <p>Filtros: {JSON.stringify(filters)}</p>
    </>
  );
}

describe("the address of a list", () => {
  it("keeps a change made while the one before is on its way", async () => {
    // Each change waits for the loader, as the session loader of /app.
    const loads: ReturnType<typeof deferred<null>>[] = [];
    const router = createMemoryRouter(
      [
        {
          path: "/lista",
          loader: () => {
            const load = deferred<null>();
            loads.push(load);
            return loads.length === 1 ? null : load.promise;
          },
          HydrateFallback: () => null,
          Component: Filters,
        },
      ],
      { initialEntries: ["/lista"] },
    );
    await render(<RouterProvider router={router} />);

    await userEvent.click(page.getByRole("button", { name: "Azul" }));
    expect(router.state.navigation.state).toBe("loading");
    await userEvent.click(page.getByRole("button", { name: "Grande" }));
    for (const load of loads) load.resolve(null);

    await expect
      .poll(() => router.state.location.search)
      .toBe("?cor=azul&tamanho=grande");
    expect(router.state.navigation.state).toBe("idle");
  });
});
