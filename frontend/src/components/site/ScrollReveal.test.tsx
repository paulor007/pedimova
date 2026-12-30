import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import "../../index.css";
import { ScrollReveal } from "./ScrollReveal";

it("moves up as it appears, instead of jumping at the end", async () => {
  const animated = new Set<string>();
  const note = (event: TransitionEvent) => animated.add(event.propertyName);
  document.addEventListener("transitionrun", note);

  try {
    await render(
      <ScrollReveal>
        <p>Cartão</p>
      </ScrollReveal>,
    );

    await expect
      .poll(() => [...animated].sort())
      .toEqual(["opacity", "translate"]);
    await expect.element(page.getByText("Cartão")).toBeVisible();
  } finally {
    document.removeEventListener("transitionrun", note);
  }
});
