import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import "../../index.css";
import { SelectField } from "./SelectField";

const OPTIONS = [
  { value: "ativo", label: "Ativos" },
  { value: "inativo", label: "Inativos" },
];

async function showField() {
  await render(<SelectField label="Situação" options={OPTIONS} />);
  return page
    .getByRole("combobox", { name: "Situação" })
    .element() as HTMLSelectElement;
}

describe("a select field", () => {
  it("has the look of the platform, not of the system", async () => {
    const field = await showField();
    const style = getComputedStyle(field);

    // Safari paints a select of the system gray, over the colors given.
    expect(style.appearance).toBe("none");
    expect(style.borderTopWidth).toBe("1px");
    expect(style.height).toBe("44px");
  });

  it("opens by a click on the arrow, which is drawn over it", async () => {
    const field = await showField();
    const arrow = field.parentElement?.querySelector("svg");
    const box = arrow?.getBoundingClientRect();

    expect(box?.width).toBe(16);
    expect(
      document.elementFromPoint((box?.left ?? 0) + 8, (box?.top ?? 0) + 8),
    ).toBe(field);
  });

  it("keeps the longest option clear of the arrow", async () => {
    const field = await showField();
    const arrow = field.parentElement?.querySelector("svg");
    const textEnd =
      field.getBoundingClientRect().right -
      Number.parseFloat(getComputedStyle(field).paddingRight);

    expect(arrow?.getBoundingClientRect().left).toBeGreaterThanOrEqual(textEnd);
  });
});
