import { Copy, Link, Trash2 } from "lucide-react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import "../../index.css";
import { ActionMenu } from "./ActionMenu";

beforeEach(async () => {
  await page.viewport(800, 600);
});

const trigger = () => page.getByRole("button", { name: "Mais ações" });
const menu = () => page.getByRole("menu", { name: "Mais ações" });
const action = (name: string) => page.getByRole("menuitem", { name });

/** The menu between two fields, at the top or at the bottom of the screen. */
async function showMenu({ atBottom = false } = {}) {
  const copyCode = vi.fn();
  const copyLink = vi.fn();
  await render(
    <div
      style={{
        position: "absolute",
        left: 300,
        ...(atBottom ? { bottom: 8 } : { top: 8 }),
      }}
    >
      <input aria-label="Campo antes" />
      <ActionMenu
        label="Mais ações"
        actions={[
          { label: "Copiar SKU", icon: Copy, onSelect: copyCode },
          { label: "Copiar link", icon: Link, onSelect: copyLink },
        ]}
      />
      <input aria-label="Campo depois" />
    </div>,
  );
  return { copyCode, copyLink };
}

/** Opens by the keyboard, as who does not use the mouse. */
async function openWith(key: string) {
  (trigger().element() as HTMLElement).focus();
  await userEvent.keyboard(key);
  await expect.element(menu()).toBeVisible();
}

describe("the menu of actions", () => {
  it("shows only the button until the person asks", async () => {
    await showMenu();

    await expect.element(trigger()).toHaveAttribute("aria-haspopup", "menu");
    await expect.element(trigger()).toHaveAttribute("aria-expanded", "false");
    await expect.element(menu()).not.toBeInTheDocument();
  });

  it("opens and closes by the button, running nothing", async () => {
    const { copyCode, copyLink } = await showMenu();

    await userEvent.click(trigger());
    await expect.element(menu()).toBeVisible();
    await expect.element(trigger()).toHaveAttribute("aria-expanded", "true");
    await expect.element(action("Copiar SKU")).toHaveFocus();

    await userEvent.click(trigger());
    await expect.element(menu()).not.toBeInTheDocument();
    await expect.element(trigger()).toHaveFocus();
    expect(copyCode).not.toHaveBeenCalled();
    expect(copyLink).not.toHaveBeenCalled();
  });

  it("runs the action chosen, once, and closes", async () => {
    const { copyCode, copyLink } = await showMenu();

    await userEvent.click(trigger());
    await userEvent.click(action("Copiar link"));

    await expect.element(menu()).not.toBeInTheDocument();
    expect(copyLink).toHaveBeenCalledOnce();
    expect(copyCode).not.toHaveBeenCalled();
  });

  // The window of an action gives the focus back to who had it before.
  it("has the focus on the button again when the action runs", async () => {
    const { copyCode } = await showMenu();
    let focused: Element | null = null;
    copyCode.mockImplementation(() => {
      focused = document.activeElement;
    });

    await openWith("{Enter}");
    await userEvent.keyboard("{Enter}");

    await expect.element(menu()).not.toBeInTheDocument();
    expect(copyCode).toHaveBeenCalledOnce();
    expect(focused).toBe(trigger().element());
  });

  it("walks through the actions by the arrows, around the ends", async () => {
    await showMenu();
    await openWith("{ArrowDown}");
    await expect.element(action("Copiar SKU")).toHaveFocus();

    await userEvent.keyboard("{ArrowDown}");
    await expect.element(action("Copiar link")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(action("Copiar SKU")).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    await expect.element(action("Copiar link")).toHaveFocus();
    await userEvent.keyboard("{Home}");
    await expect.element(action("Copiar SKU")).toHaveFocus();
    await userEvent.keyboard("{End}");
    await expect.element(action("Copiar link")).toHaveFocus();
  });

  it("opens at the last action by the arrow up", async () => {
    await showMenu();
    await openWith("{ArrowUp}");

    await expect.element(action("Copiar link")).toHaveFocus();
  });

  it("closes by Escape, back on the button", async () => {
    const { copyCode, copyLink } = await showMenu();
    await openWith("{Enter}");

    await userEvent.keyboard("{Escape}");

    await expect.element(menu()).not.toBeInTheDocument();
    await expect.element(trigger()).toHaveFocus();
    expect(copyCode).not.toHaveBeenCalled();
    expect(copyLink).not.toHaveBeenCalled();
  });

  it("closes by Tab, which goes on to the next control", async () => {
    await showMenu();
    await openWith("{Enter}");

    await userEvent.keyboard("{Tab}");

    await expect.element(menu()).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("textbox", { name: "Campo depois" }))
      .toHaveFocus();
  });

  it("closes by a click outside, which still does what it does", async () => {
    await showMenu();
    await userEvent.click(trigger());
    await expect.element(menu()).toBeVisible();

    const field = page.getByRole("textbox", { name: "Campo antes" });
    await userEvent.click(field);

    await expect.element(menu()).not.toBeInTheDocument();
    await expect.element(field).toHaveFocus();
  });

  it("opens downwards when there is room", async () => {
    await showMenu();
    await userEvent.click(trigger());
    await expect.element(menu()).toBeVisible();

    const button = trigger().element().getBoundingClientRect();
    expect(menu().element().getBoundingClientRect().top).toBeGreaterThan(
      button.bottom,
    );
  });

  it("opens upwards at the end of the screen, wholly in sight", async () => {
    await showMenu({ atBottom: true });
    await userEvent.click(trigger());
    await expect.element(menu()).toBeVisible();

    const button = trigger().element().getBoundingClientRect();
    const box = menu().element().getBoundingClientRect();
    expect(box.bottom).toBeLessThan(button.top);
    expect(box.top).toBeGreaterThanOrEqual(0);
  });

  it("sets apart, in red, the action that cannot be undone", async () => {
    await render(
      <ActionMenu
        label="Mais ações"
        actions={[
          { label: "Copiar SKU", icon: Copy, onSelect: () => {} },
          {
            label: "Excluir",
            icon: Trash2,
            tone: "danger",
            onSelect: () => {},
          },
        ]}
      />,
    );
    await userEvent.click(trigger());
    await expect.element(action("Excluir")).toBeVisible();

    const color = (name: string) =>
      getComputedStyle(action(name).element()).color;
    expect(color("Excluir")).not.toBe(color("Copiar SKU"));
    const gap =
      action("Excluir").element().getBoundingClientRect().top -
      action("Copiar SKU").element().getBoundingClientRect().bottom;
    expect(gap).toBeGreaterThanOrEqual(8);
  });

  // The person learns the action exists, and the screen says why not now.
  it("shows, and never runs, an action that cannot run now", async () => {
    const remove = vi.fn();
    await render(
      <ActionMenu
        label="Mais ações"
        actions={[
          { label: "Copiar SKU", icon: Copy, onSelect: () => {} },
          { label: "Excluir", icon: Trash2, disabled: true, onSelect: remove },
        ]}
      />,
    );
    await openWith("{ArrowUp}");
    await expect.element(action("Excluir")).toHaveFocus();
    await expect
      .element(action("Excluir"))
      .toHaveAttribute("aria-disabled", "true");

    await userEvent.keyboard("{Enter}");
    await userEvent.click(action("Excluir"), { force: true });

    await expect.element(menu()).toBeVisible();
    expect(remove).not.toHaveBeenCalled();
  });

  it("has no button for who has no action", async () => {
    await render(<ActionMenu label="Mais ações" actions={[]} />);

    await expect.element(trigger()).not.toBeInTheDocument();
  });
});
