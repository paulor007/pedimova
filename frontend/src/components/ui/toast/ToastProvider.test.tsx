import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderHook } from "vitest-browser-react";

import { ToastProvider } from "./ToastProvider";
import { useToast } from "./useToast";

/** A screen inside the provider, with its title at the top. */
function Screen({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <h1>Pedidos</h1>
      {children}
    </ToastProvider>
  );
}

/**
 * The messages API, as useToast hands it to that screen, with the act() of
 * vitest-browser-react: it tells React a test is driving the updates, which
 * the act() of React alone does not.
 */
async function showProvider() {
  const { result, act } = await renderHook(() => useToast(), {
    wrapper: Screen,
  });
  // A message that appears under a still pointer counts as hovered, and
  // pauses. The pointer waits on the title, away from where messages appear.
  await userEvent.hover(page.getByRole("heading", { name: "Pedidos" }));

  return {
    toast: result.current,
    act,
    /**
     * Moves the false clock and lets React finish what the timers changed,
     * so the page can be checked right away with plain expect.
     */
    passTime: (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms)),
  };
}

/** The messages on screen now, oldest first. */
const shown = () =>
  page
    .getByText(/^Salvo \d$/)
    .elements()
    .map((message) => message.textContent);

describe("the quick messages", () => {
  /*
   * Only the timers of the page are false. While they are, every userEvent
   * action and every expect.element retry moves the clock a little as it
   * waits, so the messages are shown through the API inside act(), and the
   * page is checked with plain expect, which does not wait.
   */
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("has its region read aloud before any message arrives", async () => {
    await showProvider();

    const region = document.querySelector('[aria-live="polite"]');
    expect(region?.textContent).toBe("");
  });

  it("takes a success away after five seconds", async () => {
    const { toast, act, passTime } = await showProvider();
    await act(() => toast.success("Salvo 1"));

    await passTime(4999);
    expect(shown()).toEqual(["Salvo 1"]);
    await passTime(1);
    expect(shown()).toEqual([]);
  });

  it("keeps a success while the pointer is over it", async () => {
    const { toast, act, passTime } = await showProvider();
    await act(() => toast.success("Salvo 1"));
    const message = page.getByText("Salvo 1");

    await act(() => userEvent.hover(message));
    await passTime(10_000);
    expect(shown()).toEqual(["Salvo 1"]);

    // Leaving starts the five seconds again. The unhover itself moved the
    // clock a little, so the check leaves a margin around the five seconds.
    await act(() => userEvent.unhover(message));
    await passTime(4000);
    expect(shown()).toEqual(["Salvo 1"]);
    await passTime(1000);
    expect(shown()).toEqual([]);
  });

  it("keeps a success while the keyboard is on it", async () => {
    const { toast, act, passTime } = await showProvider();
    await act(() => toast.success("Salvo 1"));
    const close = page.getByRole("button", { name: "Fechar mensagem" });

    await act(() => close.element().focus());
    await passTime(10_000);
    expect(shown()).toEqual(["Salvo 1"]);
  });

  it("keeps an error until the person closes it", async () => {
    const { toast, act, passTime } = await showProvider();
    await act(() => toast.error("Não foi possível salvar."));
    const alert = page.getByRole("alert");

    await passTime(60_000);
    expect(alert.query()?.textContent).toBe("Não foi possível salvar.");

    await userEvent.click(
      alert.getByRole("button", { name: "Fechar mensagem" }),
    );
    expect(alert.query()).toBeNull();
  });

  it("shows only the three newest", async () => {
    const { toast, act } = await showProvider();
    await act(() => {
      for (let n = 1; n <= 4; n++) {
        toast.success(`Salvo ${n}`);
      }
    });

    expect(shown()).toEqual(["Salvo 2", "Salvo 3", "Salvo 4"]);
  });
});
