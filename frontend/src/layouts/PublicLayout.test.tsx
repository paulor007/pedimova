import { RouterProvider, createMemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import { HomePage } from "../pages/HomePage";
import { PublicLayout } from "./PublicLayout";

describe("the public page", () => {
  // RF32: the code and the architecture are presented in the portfolio.
  it("presents the platform, with no way out to the code", async () => {
    const router = createMemoryRouter([
      {
        element: <PublicLayout />,
        children: [{ path: "/", element: <HomePage /> }],
      },
    ]);
    await render(<RouterProvider router={router} />);

    await expect.element(page.getByRole("contentinfo")).toBeVisible();
    const outside = [...document.querySelectorAll("a[href]")].filter(
      (link) => (link as HTMLAnchorElement).origin !== location.origin,
    );
    expect(outside).toEqual([]);
  });
});
