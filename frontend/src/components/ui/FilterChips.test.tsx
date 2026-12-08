import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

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

  it("shows no count while nothing is marked", async () => {
    await render(<Situations onChange={vi.fn()} />);

    await userEvent.click(page.getByRole("checkbox", { name: "Pago" }));

    await expect
      .element(page.getByRole("group", { name: "Situação" }))
      .toHaveAccessibleName("Situação");
  });
});
