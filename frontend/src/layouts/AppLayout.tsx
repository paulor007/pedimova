import { Outlet, ScrollRestoration, useLoaderData } from "react-router";
import { AppSidebar } from "../components/app/AppSidebar";
import { AppTopBar } from "../components/app/AppTopBar";
import { InactivityDialog } from "../components/app/InactivityDialog";
import { useAppRouteHandle } from "../components/app/appRouteHandle";
import { SkipLink } from "../components/ui/SkipLink";
import { pageTitle } from "../config/brand";
import type { appLoader } from "../auth/authRoutes";

/** Shell of the internal area: side menu, top bar and the current screen. */
export function AppLayout() {
  const { session } = useLoaderData<typeof appLoader>();
  const title = useAppRouteHandle()?.title ?? "Painel";

  return (
    <div className="flex min-h-dvh">
      <title>{pageTitle(title)}</title>
      <SkipLink targetId="conteudo" />

      <AppSidebar profile={session.profile} />

      <div className="flex min-w-0 flex-1 flex-col">
        <AppTopBar title={title} session={session} />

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
      </div>

      {/* Two minutes before the session ends for lack of use. */}
      <InactivityDialog />

      <ScrollRestoration />
    </div>
  );
}
