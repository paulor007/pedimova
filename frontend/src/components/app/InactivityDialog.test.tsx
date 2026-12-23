import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createMemoryRouter, RouterProvider } from "react-router";
import { render } from "vitest-browser-react";

import type { InactivityState, InactivityTracker } from "../../auth/inactivity";
import { InactivityContext } from "../../auth/inactivityContext";
import { SESSION_END } from "../../auth/sessionEnd";
import { InactivityDialog } from "./InactivityDialog";

/** A count of inactivity whose state the test sets, as the clock would. */
function fakeTracker(initial: InactivityState) {
  let state = initial;
  const listeners = new Set<() => void>();

  function set(next: InactivityState) {
    state = next;
    for (const listener of listeners) {
      listener();
    }
  }

  const tracker = {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    isOver: () => state.phase === "ended",
    stay: vi.fn(() => set({ phase: "active" })),
    restart: vi.fn(),
    forget: vi.fn(),
    stop: vi.fn(),
  } satisfies InactivityTracker;

  return { tracker, set };
}

/** The warning inside a router, with a spy in place of the Sair action. */
async function showDialog(initial: InactivityState) {
  const fake = fakeTracker(initial);
  const signOut = vi.fn(() => null);
  const router = createMemoryRouter([
    { path: "/", element: <InactivityDialog /> },
    { path: "/sair", action: signOut },
  ]);

  // The state each navigation carried, as the screens would see it.
  const leavings: unknown[] = [];
  router.subscribe(({ navigation }) => {
    if (navigation.location) {
      leavings.push(navigation.location.state);
    }
  });

  await render(
    <InactivityContext value={fake.tracker}>
      <RouterProvider router={router} />
    </InactivityContext>,
  );

  return { ...fake, signOut, leavings, dialog: page.getByRole("dialog") };
}

/** The state two minutes before the end, or the seconds given. */
function warning(seconds = 120): InactivityState {
  return { phase: "warning", endsAt: Date.now() + seconds * 1000 };
}

describe("the warning before the end for lack of use", () => {
  it("stays out of the way while the person uses the platform", async () => {
    const { dialog } = await showDialog({ phase: "active" });

    await expect.element(dialog).not.toBeInTheDocument();
  });

  it("opens as a modal that tells the time left", async () => {
    const { dialog } = await showDialog(warning());

    await expect
      .element(dialog)
      .toHaveAccessibleName("Sua sessão vai terminar");
    await expect
      .element(dialog)
      .toHaveAccessibleDescription(
        /^Por segurança, a sessão termina depois de 30 minutos sem uso\. Faltam (2:00|1:59)\.$/,
      );
    expect(dialog.element().matches(":modal")).toBe(true);
    // Staying takes one key: the focus is already on it.
    await expect
      .element(page.getByRole("button", { name: "Continuar conectado" }))
      .toHaveFocus();
  });

  it("counts the time down each second", async () => {
    const { dialog } = await showDialog(warning(3));

    await expect
      .element(dialog, { timeout: 3_000 })
      .toHaveAccessibleDescription(/Faltam 0:01\.$/);
  });

  it("stays when the person chooses to continue", async () => {
    const { tracker, dialog } = await showDialog(warning());

    await page.getByRole("button", { name: "Continuar conectado" }).click();

    expect(tracker.stay).toHaveBeenCalledOnce();
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it("stays on Escape, without leaving", async () => {
    const { tracker, signOut, dialog } = await showDialog(warning());
    await expect.element(dialog).toBeVisible();

    await userEvent.keyboard("{Escape}");

    expect(tracker.stay).toHaveBeenCalledOnce();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("leaves through the same action as the Sair button", async () => {
    const { tracker, signOut, leavings } = await showDialog(warning());

    await page.getByRole("button", { name: "Sair agora" }).click();

    await vi.waitFor(() => {
      expect(signOut).toHaveBeenCalledOnce();
    });
    // The time is up: no screen may ask something first.
    expect(leavings).toContainEqual(SESSION_END);
    expect(tracker.stay).not.toHaveBeenCalled();
  });

  it("closes when the person stays in another tab", async () => {
    const { set, dialog } = await showDialog(warning());
    await expect.element(dialog).toBeVisible();

    set({ phase: "active" });

    await expect.element(dialog).not.toBeInTheDocument();
  });
});
