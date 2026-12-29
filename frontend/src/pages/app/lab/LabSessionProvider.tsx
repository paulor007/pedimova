import { useSyncExternalStore, type ReactNode } from "react";

import { can } from "../../../domain/permissions";
import type { UserProfile } from "../../../domain/userProfile";
import { useServices } from "../../../services/servicesContext";
import { useFreshLoad } from "../records/useFreshLoad";
import { LabSessionContext } from "./labSessionContext";

type LabSessionProviderProps = Readonly<{
  profile: UserProfile;
  children: ReactNode;
}>;

/**
 * Follows the session of the lab of this browser, for every screen. A browser
 * that started none asks nothing.
 */
export function LabSessionProvider({
  profile,
  children,
}: LabSessionProviderProps) {
  const { lab } = useServices();
  const started = useSyncExternalStore(lab.subscribe, lab.started);
  const follows = started && can(profile, "lab:use");
  const session = useFreshLoad(
    follows ? "the session" : "none",
    async (signal) => (follows ? (await lab.now({ signal })).session : null),
  );

  return (
    <LabSessionContext value={session.value ?? null}>
      {children}
    </LabSessionContext>
  );
}
