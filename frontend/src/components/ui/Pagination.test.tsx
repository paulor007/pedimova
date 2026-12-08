import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { Pagination } from "./Pagination";

/** The pages of a list of 45 orders, 20 to a page, showing `current`. */
async function showPage(current: number, pageCount = 3) {
  const onPageChange = vi.fn();

  await render(
    <Pagination
      page={current}
      pageCount={pageCount}
      summary="Mostrando 21–40 de 45 pedidos"
      onPageChange={onPageChange}
    />,
  );

  return {
    onPageChange,
    previous: page.getByRole("button", { name: "Anterior" }),
    next: page.getByRole("button", { name: "Próxima" }),
  };
}

describe("the pages of a list", () => {
  it("says what is shown in a region read aloud on change", async () => {
    await showPage(2);

    const summary = page.getByText("Mostrando 21–40 de 45 pedidos");
    await expect.element(summary).toHaveAttribute("aria-live", "polite");
    await expect
      .element(page.getByRole("navigation", { name: "Paginação" }))
      .toBeVisible();
  });

  it("offers no buttons when everything fits in one page", async () => {
    const { previous, next } = await showPage(1, 1);

    await expect.element(previous).not.toBeInTheDocument();
    await expect.element(next).not.toBeInTheDocument();
  });

  it("asks for the page before and the page after", async () => {
    const { onPageChange, previous, next } = await showPage(2);

    await userEvent.click(previous);
    await userEvent.click(next);

    expect(onPageChange.mock.calls).toEqual([[1], [3]]);
  });

  it("on the first page, lets the keyboard reach Anterior but asks nothing", async () => {
    const { onPageChange, previous } = await showPage(1);

    await expect.element(previous).toHaveAttribute("aria-disabled", "true");
    // Tab, as a keyboard user does: disabled or tabIndex={-1} would skip it.
    await userEvent.tab();
    await expect.element(previous).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    await expect.element(previous).toHaveFocus();
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("on the last page, asks nothing with Próxima", async () => {
    const { onPageChange, next } = await showPage(3);

    await expect.element(next).toHaveAttribute("aria-disabled", "true");
    // Playwright will not click what is aria-disabled; force clicks anyway.
    await userEvent.click(next, { force: true });

    expect(onPageChange).not.toHaveBeenCalled();
  });
});
