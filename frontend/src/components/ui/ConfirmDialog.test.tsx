import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import "../../index.css";
import { ConfirmDialog } from "./ConfirmDialog";

type Options = Partial<{
  open: boolean;
  confirming: boolean;
  confirmDisabled: boolean;
  error: string;
}>;

/** The window as a screen uses it, with spies in place of the actions. */
async function showDialog(options: Options = {}) {
  const onConfirm = vi.fn();
  const onClose = vi.fn();

  await render(
    <ConfirmDialog
      open={options.open ?? true}
      title="Cancelar o pedido 1042?"
      description="O estoque reservado volta a ficar disponível."
      confirmLabel="Cancelar pedido"
      cancelLabel="Manter pedido"
      confirming={options.confirming}
      confirmDisabled={options.confirmDisabled}
      error={options.error}
      onConfirm={onConfirm}
      onClose={onClose}
    />,
  );

  return { onConfirm, onClose, dialog: page.getByRole("dialog") };
}

/** A parent that owns `open`, as the screens do. */
function OrderActions() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Cancelar pedido 1042
      </button>
      <ConfirmDialog
        open={open}
        title="Cancelar o pedido 1042?"
        description="O estoque reservado volta a ficar disponível."
        confirmLabel="Cancelar pedido"
        cancelLabel="Manter pedido"
        onConfirm={() => setOpen(false)}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

describe("the confirmation window", () => {
  it("opens as a modal, named by its question and described", async () => {
    const { dialog } = await showDialog();

    await expect.element(dialog).toBeVisible();
    await expect
      .element(dialog)
      .toHaveAccessibleName("Cancelar o pedido 1042?");
    await expect
      .element(dialog)
      .toHaveAccessibleDescription(
        "O estoque reservado volta a ficar disponível.",
      );
    // :modal holds only after showModal(): the rest of the page is inert.
    expect(dialog.element().matches(":modal")).toBe(true);
  });

  it("stays out of the way while closed", async () => {
    const { dialog } = await showDialog({ open: false });

    await expect.element(dialog).not.toBeInTheDocument();
  });

  it("confirms when the action is chosen", async () => {
    const { onConfirm, onClose } = await showDialog();

    await userEvent.click(
      page.getByRole("button", { name: "Cancelar pedido" }),
    );

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("asks the parent to close on Escape, and waits for its answer", async () => {
    const { onClose, dialog } = await showDialog();

    await userEvent.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalledOnce();
    // The parent kept open = true, so the window must still be there.
    await expect.element(dialog).toBeVisible();
  });

  it("cannot be left while the action runs", async () => {
    const { onClose } = await showDialog({ confirming: true });

    await userEvent.keyboard("{Escape}");

    expect(onClose).not.toHaveBeenCalled();
    await expect
      .element(page.getByRole("button", { name: "Manter pedido" }))
      .toBeDisabled();
  });

  // A SKU has up to 32 letters, and no space to break the line at.
  it("fits a phone, however long the code it names", async () => {
    await page.viewport(320, 640);
    const code = "ABCDEFGHIJKLMNOPQRSTUVWXYZ123456";
    await render(
      <ConfirmDialog
        open
        title={`Desativar o produto ${code}?`}
        description={`O produto ${code} não entra em novos pedidos.`}
        confirmLabel="Desativar produto"
        onConfirm={() => {}}
        onClose={() => {}}
      >
        <p>Digite {code} para confirmar.</p>
      </ConfirmDialog>,
    );

    const window = page.getByRole("dialog").element();
    expect(window.clientWidth).toBeLessThanOrEqual(320);
    expect(window.scrollWidth).toBe(window.clientWidth);
  });

  it("waits for what is missing, and can still be left", async () => {
    const { onConfirm, onClose, dialog } = await showDialog({
      confirmDisabled: true,
    });

    await expect
      .element(dialog.getByRole("button", { name: "Cancelar pedido" }))
      .toBeDisabled();
    await userEvent.click(
      dialog.getByRole("button", { name: "Manter pedido" }),
    );
    expect(onClose).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("says why the last attempt failed, inside the window", async () => {
    const { dialog } = await showDialog({
      error: "Não foi possível cancelar. Tente de novo.",
    });

    await expect
      .element(dialog.getByRole("alert"))
      .toHaveTextContent("Não foi possível cancelar. Tente de novo.");
  });

  it("opens from the keyboard with the focus on the way out", async () => {
    await render(<OrderActions />);

    await userEvent.tab();
    await userEvent.keyboard("{Enter}");

    // An Enter pressed a moment too late must not cancel the order.
    await expect
      .element(page.getByRole("button", { name: "Manter pedido" }))
      .toHaveFocus();
  });

  it("closes when the parent says so and gives the focus back", async () => {
    await render(<OrderActions />);
    const opener = page.getByRole("button", { name: "Cancelar pedido 1042" });

    // By the keyboard: Safari does not focus a button on a click, so only a
    // focused opener can get the focus back in every browser.
    await userEvent.tab();
    await expect.element(opener).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.keyboard("{Escape}");

    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await expect.element(opener).toHaveFocus();
  });
});
