import { FlaskConical } from "lucide-react";

import { TextLink } from "../../../components/ui/TextLink";
import { shortLabCode } from "../../../domain/lab";
import { TimeLeft } from "../payments/TimeLeft";
import { LAB_PATH } from "./labPaths";
import { useAskingLabSession, useLabSession } from "./labSessionContext";

/** On every other screen: what is created here now is of the lab. */
export function LabBanner() {
  const session = useLabSession();
  const asking = useAskingLabSession();

  if (session === null) {
    return asking && <PlaceOfBanner />;
  }
  return (
    <aside
      aria-label="Sessão de laboratório"
      className="border-b border-domain-platform/40 bg-domain-platform/10"
    >
      <p className="page-container flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
        <span className="flex items-center gap-2 font-medium">
          <FlaskConical
            aria-hidden="true"
            className="size-4 shrink-0 text-domain-platform"
          />
          Sessão de laboratório ativa
        </span>
        <span className="text-fg-muted">
          <span className="font-mono text-xs">
            {shortLabCode(session.code)}
          </span>{" "}
          · encerra em <TimeLeft until={session.endsAt} /> sem uso
        </span>
        <TextLink to={LAB_PATH}>Abrir o laboratório</TextLink>
      </p>
    </aside>
  );
}

/** The same lines, unseen: the screen below starts where it is going to stay. */
function PlaceOfBanner() {
  return (
    <div aria-hidden="true" className="invisible border-b">
      <p className="page-container flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
        <span className="pl-6 font-medium">Sessão de laboratório ativa</span>
        <span>
          <span className="font-mono text-xs">lab-0000</span> · encerra em 30:00
          sem uso
        </span>
        <span>Abrir o laboratório</span>
      </p>
    </div>
  );
}
