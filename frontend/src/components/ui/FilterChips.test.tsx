import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import "../../index.css";
import { FilterChips } from "./FilterChips";

const SITUATIONS = [
  { value: "paid", label: "Pago" },
  { value: "shipped", label: "Enviado" },
  { value: "delivered", label: "Entregue" },
] as const;

type Situation = (typeof SITUATIONS)[number]["value"];

/** A parent that owns what is marked, and reports each change. */
function Situations({ onChange }: { onChange: (marked: Situation[]) => void }) {
  const [marked, setMarked] = useState<Situation[]>(["paid"]);

  return (
    <FilterChips
      legend="Situação"
      options={SITUATIONS}
      selected={marked}
      onChange={(next) => {
        onChange(next);
        setMarked(next);
      }}
    />
  );
}

describe("the chips of a filter", () => {
  it("names the group with the count of marked options", async () => {
    await render(<Situations onChange={vi.fn()} />);

    await expect
      .element(page.getByRole("group", { name: "Situação (1)" }))
      .toBeVisible();
  });

  it("is a checkbox for each option, marked as the parent says", async () => {
    await render(<Situations onChange={vi.fn()} />);

    await expect
      .element(page.getByRole("checkbox", { name: "Pago" }))
      .toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "Enviado" }))
      .not.toBeChecked();
  });

  it("adds an option and takes one away, keeping the others", async () => {
    const onChange = vi.fn();
    await render(<Situations onChange={onChange} />);

    await userEvent.click(page.getByRole("checkbox", { name: "Enviado" }));
    await userEvent.click(page.getByRole("checkbox", { name: "Pago" }));

    expect(onChange.mock.calls).toEqual([[["paid", "shipped"]], [["shipped"]]]);
    await expect
      .element(page.getByRole("group", { name: "Situação (1)" }))
      .toBeVisible();
  });

  it("draws nothing around an option, and keeps the room to touch it", async () => {
    await page.viewport(390, 844);
    await render(<Situations onChange={vi.fn()} />);

    for (const name of ["Pago", "Enviado"]) {
      const option = page
        .getByRole("checkbox", { name })
        .element()
        .closest("label")!;
      const { borderTopWidth, backgroundColor } = getComputedStyle(option);
      expect([borderTopWidth, backgroundColor]).toEqual([
        "0px",
        "rgba(0, 0, 0, 0)",
      ]);
      expect(option.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  });

  it("shows no count while nothing is marked", async () => {
    await render(<Situations onChange={vi.fn()} />);

    await userEvent.click(page.getByRole("checkbox", { name: "Pago" }));

    await expect
      .element(page.getByRole("group", { name: "Situação" }))
      .toHaveAccessibleName("Situação");
  });
});
