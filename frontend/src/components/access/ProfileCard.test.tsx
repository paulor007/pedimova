import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import "../../index.css";
import { ProfileCard } from "./ProfileCard";

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe("the card of a profile", () => {
  it("stays still under the mouse, so a click at its edge is not lost", async () => {
    await render(
      <ProfileCard
        profile="ADMIN"
        position={1}
        isCurrent={false}
        isEntering={false}
        isChosen={false}
      />,
    );
    const card = page.getByRole("article", { name: "Administrador" });
    const button = page.getByRole("button", {
      name: "Entrar como Administrador",
    });
    const before = button.element().getBoundingClientRect();

    await userEvent.hover(card);
    await Promise.all(
      card
        .element()
        .getAnimations()
        .map((animation) => animation.finished),
    );

    // The card did answer to the mouse, with its border.
    expect(card.element().matches(":hover")).toBe(true);
    expect(button.element().getBoundingClientRect().top).toBe(before.top);
    // The last line of the button is still the button.
    expect(document.elementFromPoint(before.left + 20, before.bottom - 1)).toBe(
      button.element(),
    );
  });
});
