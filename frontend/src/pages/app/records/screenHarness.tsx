import {
  createMemoryRouter,
  Outlet,
  RouterProvider,
  type InitialEntry,
  type RouteObject,
} from "react-router";
import { render } from "vitest-browser-react";

import { ToastProvider } from "../../../components/ui/toast/ToastProvider";
import type { LabSession } from "../../../domain/lab";
import type { UserProfile } from "../../../domain/userProfile";
import type { PlatformServices } from "../../../services/platformServices";
import { ServicesContext } from "../../../services/servicesContext";
import { APP_ROUTE_ID } from "../../../auth/authRoutes";
import { LabSessionContext } from "../lab/labSessionContext";

/*
 * For the tests of the screens: a screen inside the internal area, with a
 * session of the profile chosen and the services the test writes, in place
 * of the demonstration and of the API (ADR 0002).
 */

/** The services a test gives, the others failing if a screen calls them. */
export function servicesWith(
  given: Partial<PlatformServices>,
): PlatformServices {
  return new Proxy(given as PlatformServices, {
    get(target, area: string) {
      if (area in target) {
        return target[area as keyof PlatformServices];
      }
      throw new Error(`The screen used ${area}, which this test does not give`);
    },
  });
}

/** Opens the address in a router with these screens under /app. */
export async function renderScreen({
  path,
  routes,
  services,
  profile = "ADMIN",
  labSession = null,
}: {
  /** The address, or an entry of the history with its state */
  path: InitialEntry;
  routes: RouteObject[];
  services: Partial<PlatformServices>;
  profile?: UserProfile;
  /** The open session of the lab of this browser, if any */
  labSession?: LabSession | null;
}) {
  const router = createMemoryRouter(
    [
      {
        id: APP_ROUTE_ID,
        path: "/app",
        loader: () => ({ session: { profile, userName: "Pessoa de teste" } }),
        HydrateFallback: () => null,
        element: (
          // The same space at the sides as in the layout.
          <LabSessionContext value={{ session: labSession, asking: false }}>
            <main className="page-container">
              <Outlet />
            </main>
          </LabSessionContext>
        ),
        children: routes,
      },
    ],
    { initialEntries: [path] },
  );

  const screen = await render(
    <ServicesContext value={servicesWith(services)}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ServicesContext>,
  );

  return { router, screen };
}

/** A promise the test resolves when it wants, to see what shows meanwhile. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
