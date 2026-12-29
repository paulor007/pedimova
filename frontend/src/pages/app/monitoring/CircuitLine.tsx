import { StatusBadge } from "../../../components/ui/StatusBadge";
import { shortLabCode } from "../../../domain/lab";
import {
  CIRCUIT_STATE,
  PLATFORM_PROGRAM,
  type Circuit,
} from "../../../domain/monitoring";
import { formatCount } from "../../../lib/count";

/** How a circuit breaker is, and by which calls it judges. */
export function CircuitLine({ circuit }: { circuit: Circuit }) {
  const { origin, destination, session, state, calls, failures } = circuit;
  const appearance = state === null ? null : CIRCUIT_STATE[state];

  return (
    <div className="grid gap-1.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="min-w-0 wrap-anywhere">
          <span className="font-mono">
            {PLATFORM_PROGRAM[origin].name} <span aria-hidden="true">→</span>
            <span className="sr-only">para</span>{" "}
            {PLATFORM_PROGRAM[destination].name}
          </span>
          {session !== null && (
            <>
              {" "}
              <span className="whitespace-nowrap text-domain-platform">
                (sessão {shortLabCode(session)})
              </span>
            </>
          )}
        </span>
        <StatusBadge tone={appearance?.tone ?? "neutral"}>
          {appearance?.label ?? "Sem resposta"}
        </StatusBadge>
      </div>
      <p className="text-fg-muted">
        {appearance === null
          ? "O serviço de origem não disse como ele está."
          : `${appearance.meaning} ${lastCallsOf(calls, failures)}`}
      </p>
    </div>
  );
}

function lastCallsOf(calls: number, failures: number): string {
  if (calls === 0) {
    return "Nenhuma chamada recente.";
  }
  const last =
    calls === 1 ? "na última chamada" : `nas últimas ${calls} chamadas`;
  return failures === 0
    ? `Nenhuma falha ${last}.`
    : `${formatCount(failures, "falha", "falhas")} ${last}.`;
}
