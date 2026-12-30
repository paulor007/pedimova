import { expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import "../../../index.css";
import type { UserProfile } from "../../../domain/userProfile";
import { renderScreen } from "../records/screenHarness";
import { labApi, labSessionOf } from "./fakeLab";
import { LabBanner } from "./LabBanner";
import { LabSessionProvider } from "./LabSessionProvider";

async function showBanner(
  lab = labApi({ session: labSessionOf() }),
  profile: UserProfile = "ADMIN",
) {
  await renderScreen({
    path: "/app/pedidos",
    profile,
    services: { lab: lab.service },
    routes: [
      {
        path: "pedidos",
        element: (
          <LabSessionProvider profile={profile}>
            <LabBanner />
            <h1>Pedidos</h1>
          </LabSessionProvider>
        ),
      },
    ],
  });
  return lab;
}

const banner = () =>
  page.getByRole("complementary", { name: "Sessão de laboratório" });

it("says on every screen that a session is open, and until when", async () => {
  await showBanner();

  await expect
    .element(banner())
    .toMatchTextContent(
      /Sessão de laboratório ativa.*lab-7F3K · encerra em (30:00|29:5\d) sem uso/,
    );
  await expect
    .element(page.getByRole("link", { name: "Abrir o laboratório" }))
    .toHaveAttribute("href", "/app/laboratorio");
});

it("comes and goes with the session, also from another tab", async () => {
  const lab = await showBanner(labApi());
  await expect.element(page.getByRole("heading")).toBeVisible();
  expect(banner().elements()).toEqual([]);
  // A browser without a session asks nothing.
  expect(lab.service.now).not.toHaveBeenCalled();

  lab.change(labSessionOf());
  await expect.element(banner()).toBeVisible();

  lab.change(null);
  await expect.poll(() => banner().elements()).toEqual([]);
});

// The key stays in the browser, and another person may enter in it.
it("is nothing to who may not use the lab", async () => {
  const lab = await showBanner(
    labApi({ session: labSessionOf() }),
    "ATTENDANT",
  );
  await expect.element(page.getByRole("heading")).toBeVisible();

  await vi.waitFor(() => expect(lab.service.started).toHaveBeenCalled());
  expect(banner().elements()).toEqual([]);
  expect(lab.service.now).not.toHaveBeenCalled();
});

it("has its place kept while the session is asked, so the screen does not move", async () => {
  const lab = labApi({ session: labSessionOf() });
  const answer = await lab.service.now();
  let tell = () => {};
  lab.service.now.mockReturnValueOnce(
    new Promise((resolve) => {
      tell = () => resolve(answer);
    }),
  );
  await showBanner(lab);
  const title = page.getByRole("heading", { name: "Pedidos" });
  const top = () => title.element().getBoundingClientRect().top;
  await expect.element(title).toBeVisible();
  const before = top();
  expect(before).toBeGreaterThan(0);
  expect(banner().elements()).toEqual([]);

  tell();

  await expect.element(banner()).toBeVisible();
  expect(top()).toBe(before);
});
