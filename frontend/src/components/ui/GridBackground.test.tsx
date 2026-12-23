import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import themeCss from "../../../../keycloak/themes/pedimova/login/resources/css/pedimova.css?raw";
import "../../index.css";
import { GridBackground } from "./GridBackground";

/** The background of the login page, with the style sheet of its theme. */
async function loginBackground(): Promise<Element> {
  const frame = document.createElement("iframe");
  frame.srcdoc = `<style>${themeCss}</style><div class="fundo"><div class="fundo-grade"></div></div>`;
  const loaded = new Promise((resolve) => {
    frame.addEventListener("load", resolve, { once: true });
  });
  document.body.append(frame);
  await loaded;
  return frame.contentDocument?.querySelector(".fundo-grade") as Element;
}

function gridOf(element: Element) {
  const view = element.ownerDocument.defaultView as Window;
  const style = view.getComputedStyle(element);
  return {
    lines: style.backgroundImage,
    size: style.backgroundSize,
    opacity: style.opacity,
  };
}

afterEach(() => {
  document.querySelector("iframe")?.remove();
});

describe("the grid behind the pages", () => {
  // The login page belongs to Keycloak and has no Tailwind: its theme
  // repeats the grid by hand. When only one side changes, the background
  // changes between choosing a profile and typing the password.
  it("is the same on the login page", async () => {
    const screen = await render(<GridBackground position="absolute" />);
    const grid = gridOf(
      screen.container.querySelector(".bg-section-grid") as Element,
    );

    expect(grid.size).toContain("56px 56px");
    expect(grid.lines).toContain("linear-gradient");
    expect(gridOf(await loginBackground())).toEqual(grid);
  });

  it("is out of the way of the mouse and of screen readers", async () => {
    const screen = await render(<GridBackground position="fixed" />);
    const background = screen.container.firstElementChild as Element;

    expect(background.getAttribute("aria-hidden")).toBe("true");
    expect(getComputedStyle(background).pointerEvents).toBe("none");
  });
});
