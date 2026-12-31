import { RouterProvider, createMemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import { PublicLayout } from "./PublicLayout";

describe("the public pages", () => {
  // RF32: the page that presents the project says where its code is.
  it.each(["/", "/entrar"])("lead to the code from %s", async (path) => {
    const router = createMemoryRouter(
      [
        {
          element: <PublicLayout />,
          children: [{ path, element: <h1>Uma página</h1> }],
        },
      ],
      { initialEntries: [path] },
    );
    await render(<RouterProvider router={router} />);

    const code = page
      .getByRole("contentinfo")
      .getByRole("link", { name: /^Código e arquitetura no GitHub/ });
    await expect
      .element(code)
      .toHaveAttribute("href", "https://github.com/paulor007/pedimova");
    await expect.element(code).toHaveAttribute("target", "_blank");
  });
});
