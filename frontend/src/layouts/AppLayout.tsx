import type { CSSProperties } from "react";
import { Outlet, ScrollRestoration, useLoaderData } from "react-router";
import { AppSidebar } from "../components/app/AppSidebar";
import { AppTopBar } from "../components/app/AppTopBar";
import { InactivityDialog } from "../components/app/InactivityDialog";
import { MODULE_COLOR } from "../components/app/moduleAppearance";
import { useAppRouteHandle } from "../components/app/appRouteHandle";
import { GridBackground } from "../components/ui/GridBackground";
import { PageAnnouncer } from "../components/ui/PageAnnouncer";
import { SkipLink } from "../components/ui/SkipLink";
import { pageTitle } from "../config/brand";
import type { appLoader } from "../auth/authRoutes";
import { scrollKeyOf } from "../lib/scrollKey";
import { LabBanner } from "../pages/app/lab/LabBanner";
import { LabSessionProvider } from "../pages/app/lab/LabSessionProvider";

/** Shell of the internal area: side menu, top bar and the current screen. */
export function AppLayout() {
  const { session } = useLoaderData<typeof appLoader>();
  const { title = "Painel", module = "dashboard" } = useAppRouteHandle() ?? {};

  return (
    <div
      // The color of the module, for the icon and the main card of its screens.
      style={{ "--domain": MODULE_COLOR[module] } as CSSProperties}
      className="isolate flex min-h-dvh"
    >
      <title>{pageTitle(title)}</title>
      <SkipLink targetId="conteudo" />
      <PageAnnouncer title={title} />

      {/* Behind the content only: the menu and the top bar cover it. */}
      <GridBackground position="fixed" />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-40 -right-24 -z-10 size-128 max-w-full rounded-full bg-accent/7 blur-3xl"
      />

      <AppSidebar profile={session.profile} />

      <div className="flex min-w-0 flex-1 flex-col">
        <AppTopBar title={title} session={session} />

        <LabSessionProvider profile={session.profile}>
          {/* The lab itself says it better. */}
          {module !== "lab" && <LabBanner />}

          <main
            id="conteudo"
            tabIndex={-1}
            className="page-container flex-1 py-8 outline-none lg:py-10"
          >
            {/*
             * Keyed by profile: when the session changes to another profile,
             * the screen starts over instead of keeping an error or state that
             * belonged to the previous one.
             */}
            <Outlet key={session.profile} />
          </main>
        </LabSessionProvider>
      </div>

      {/* Two minutes before the session ends for lack of use. */}
      <InactivityDialog />

      <ScrollRestoration getKey={scrollKeyOf} />
    </div>
  );
}
