import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import { TextField } from "./TextField";

// TextField is the simplest user of FormField: what holds here holds for
// every field built on it.
describe("a form field", () => {
  it("is named by its label", async () => {
    await render(<TextField label="Nome do cliente" />);

    await expect
      .element(page.getByRole("textbox", { name: "Nome do cliente" }))
      .toBeVisible();
  });

  it("reads the error before the help", async () => {
    await render(
      <TextField
        label="Nome do cliente"
        hint="Como aparece na nota fiscal."
        error="Informe o nome do cliente."
      />,
    );

    await expect
      .element(page.getByRole("textbox"))
      .toHaveAccessibleDescription(
        "Informe o nome do cliente. Como aparece na nota fiscal.",
      );
  });

  it("is valid and optional unless told otherwise", async () => {
    await render(<TextField label="Complemento" />);
    const field = page.getByRole("textbox", { name: "Complemento" });

    await expect.element(field).not.toHaveAttribute("aria-invalid");
    await expect.element(field).not.toHaveAttribute("aria-required");
  });

  it("is marked invalid and required when it is", async () => {
    await render(
      <TextField label="Nome do cliente" required error="Informe o nome." />,
    );
    const field = page.getByRole("textbox", { name: "Nome do cliente" });

    await expect.element(field).toHaveAttribute("aria-invalid", "true");
    await expect.element(field).toHaveAttribute("aria-required", "true");
  });

  it("announces an error that appears, from a region already there", async () => {
    const screen = await render(<TextField label="Nome do cliente" />);
    // Screen readers only announce changes inside a region they already know.
    const region = screen.container.querySelector('[aria-live="polite"]');
    expect(region).not.toBeNull();

    await screen.rerender(
      <TextField label="Nome do cliente" error="Informe o nome do cliente." />,
    );

    expect(region?.isConnected).toBe(true);
    expect(region?.textContent).toBe("Informe o nome do cliente.");
  });
});
