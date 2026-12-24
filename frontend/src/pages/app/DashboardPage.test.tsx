import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../index.css";
import { DashboardPage } from "./DashboardPage";
import { renderScreen } from "./records/screenHarness";

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe("the areas of the panel", () => {
  it("stay still under the mouse, so a click at the edge is not lost", async () => {
    await renderScreen({
      path: "/app",
      services: {},
      routes: [{ index: true, Component: DashboardPage }],
    });
    const card = page.getByRole("listitem").filter({ hasText: "Produtos" });
    const before = card.element().getBoundingClientRect();

    await userEvent.hover(card);
    await Promise.all(
      card
        .element()
        .getAnimations()
        .map((animation) => animation.finished),
    );

    expect(card.element().matches(":hover")).toBe(true);
    expect(card.element().getBoundingClientRect().top).toBe(before.top);
    // The whole card is the link, up to its last line.
    expect(
      document
        .elementFromPoint(before.left + 40, before.bottom - 2)
        ?.closest("a")
        ?.getAttribute("href"),
    ).toBe("/app/produtos");
  });
});
