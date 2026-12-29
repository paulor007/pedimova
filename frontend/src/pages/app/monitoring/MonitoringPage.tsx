import { CircleCheck, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { ScreenHeader } from "../../../components/app/ScreenHeader";
import { Alert } from "../../../components/ui/Alert";
import { Card } from "../../../components/ui/Card";
import { ExternalLink } from "../../../components/ui/ExternalLink";
import { Skeleton } from "../../../components/ui/Skeleton";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { TextLink } from "../../../components/ui/TextLink";
import { metricsUrl } from "../../../config/metrics";
import { tracesUrl } from "../../../config/traces";
import { PLATFORM_SERVICE } from "../../../domain/event";
import {
  CIRCUIT_STATE,
  PLATFORM_PROGRAM,
  PROGRAM_STATUS,
  type Circuit,
  type PlatformHealth,
  type ProgramHealth,
  type ProgramStatus,
  type QueueLoad,
} from "../../../domain/monitoring";
import { cn } from "../../../lib/cn";
import { formatCount } from "../../../lib/count";
import { formatDuration } from "../../../lib/duration";
import { useServices } from "../../../services/servicesContext";
import { EVENTS_PATH } from "../events/eventPaths";
import { PanelPart } from "../records/PanelPart";
import { UpToDate } from "../records/UpToDate";
import { useFreshLoad } from "../records/useFreshLoad";
import { MONITORING_PAUSE_MS } from "./monitoringPaths";

const percent = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 1,
});
const names = new Intl.ListFormat("pt-BR", { type: "conjunction" });

/** From here on, the errors of a program are more than a stumble. */
const MANY_ERRORS = 0.05;

/** T15: how each part of the platform is, at a glance (RF29). */
export function MonitoringPage() {
  const { monitoring } = useServices();
  const health = useFreshLoad(
    "platform",
    (signal) => monitoring.now({ signal }),
    MONITORING_PAUSE_MS,
  );

  return (
    <div className="grid gap-6" aria-busy={health.value === undefined}>
      <ScreenHeader
        module="monitoring"
        action={
          health.value && <UpToDate failing={health.error !== undefined} />
        }
      >
        <p className="max-w-2xl text-fg-muted">
          Como está agora cada serviço, as chamadas entre eles e as filas de
          mensagens.
        </p>
        <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <ExternalLink href={metricsUrl()}>Abrir no Grafana</ExternalLink>
          <ExternalLink href={tracesUrl()}>Abrir no Jaeger</ExternalLink>
        </p>
      </ScreenHeader>

      <div>
        <PanelPart part={health} placeholder={<Placeholder />}>
          {(found) => <Platform health={found} />}
        </PanelPart>
      </div>
    </div>
  );
}

function Placeholder() {
  return (
    <>
      <p aria-live="polite" className="sr-only">
        Consultando a plataforma…
      </p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="h-44 rounded-card" />
        ))}
      </div>
    </>
  );
}

function Platform({ health }: { health: PlatformHealth }) {
  return (
    <div className="grid gap-6">
      <Summary health={health} />

      <section aria-labelledby="servicos" className="grid gap-4">
        <h2 id="servicos" className="text-lg font-semibold">
          Serviços
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {health.programs.map((program) => (
            <li key={program.program} className="min-w-0">
              <ProgramCard health={program} />
            </li>
          ))}
        </ul>
        <p className="text-sm text-fg-muted">
          O tempo de resposta é o de 95% das chamadas dos últimos 5 minutos. As
          medidas chegam a cada 15 segundos.
        </p>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card
          role="region"
          aria-labelledby="circuitos"
          className="grid min-w-0 gap-4"
        >
          <div className="grid gap-1">
            <h2 id="circuitos" className="text-lg font-semibold">
              Circuit breakers
            </h2>
            <p className="text-sm text-fg-muted">
              Quando um serviço para de responder, quem o chama deixa de
              insistir por alguns segundos e depois tenta de novo.
            </p>
          </div>
          <ul className="divide-y divide-line">
            {health.circuits.map((circuit) => (
              <li
                key={`${circuit.origin} ${circuit.destination}`}
                className="py-4 first:pt-0 last:pb-0"
              >
                <CircuitLine circuit={circuit} />
              </li>
            ))}
          </ul>
        </Card>

        <Card
          role="region"
          aria-labelledby="filas"
          className="grid min-w-0 gap-4"
        >
          <div className="grid gap-1">
            <h2 id="filas" className="text-lg font-semibold">
              Filas de mensagens
            </h2>
            <p className="text-sm text-fg-muted">
              O que um serviço avisou e o outro ainda vai tratar.
            </p>
          </div>
          {health.queues === null ? (
            <Alert tone="warning">
              Não foi possível medir as filas agora. As mensagens não se perdem
              por isso.
            </Alert>
          ) : (
            <ul className="divide-y divide-line">
              {health.queues.map((queue) => (
                <li key={queue.queue} className="py-4 first:pt-0 last:pb-0">
                  <QueueLine load={queue} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

const namesOf = (programs: readonly ProgramHealth[], status: ProgramStatus) =>
  programs
    .filter((program) => program.status === status)
    .map(({ program }) => PLATFORM_PROGRAM[program].name);

/** The worst news first; with none, that all is well. */
function Summary({ health }: { health: PlatformHealth }) {
  const down = namesOf(health.programs, "DOWN");
  const slow = namesOf(health.programs, "SLOW");
  const well = down.length === 0 && slow.length === 0;
  const Icon = well ? CircleCheck : TriangleAlert;

  return (
    <p
      role="status"
      className={cn(
        "flex items-start gap-3 rounded-card border p-4 text-sm font-medium",
        well
          ? "border-success/40 bg-success/10"
          : down.length > 0
            ? "border-danger/40 bg-danger/10"
            : "border-warning/40 bg-warning/10",
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          "mt-0.5 size-4 shrink-0",
          well
            ? "text-success"
            : down.length > 0
              ? "text-danger"
              : "text-warning",
        )}
      />
      <span className="min-w-0 wrap-anywhere">
        {well && "Todos os serviços estão no ar."}
        {down.length > 0 && `Fora do ar: ${names.format(down)}. `}
        {slow.length > 0 && `Lento: ${names.format(slow)}.`}
      </span>
    </p>
  );
}

function ProgramCard({ health }: { health: ProgramHealth }) {
  const { name, role } = PLATFORM_PROGRAM[health.program];
  const { label, tone } = PROGRAM_STATUS[health.status];
  const { calls } = health;

  return (
    <Card className="grid h-full content-start gap-4">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="min-w-0 font-mono text-sm font-semibold wrap-anywhere">
            {name}
          </h3>
          <StatusBadge tone={tone}>{label}</StatusBadge>
        </div>
        <p className="text-sm text-fg-muted">{role}</p>
      </div>

      {calls === null ? (
        <p className="text-sm text-fg-muted">Sem medidas agora.</p>
      ) : calls.count === 0 ? (
        <p className="text-sm text-fg-muted">
          Nenhuma chamada nos últimos 5 minutos.
        </p>
      ) : (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <Measure name="Tempo de resposta">
            {calls.p95Ms === null ? "—" : formatDuration(calls.p95Ms)}
          </Measure>
          <Measure name="Taxa de erro">
            <span
              className={
                calls.errorRate >= MANY_ERRORS ? "text-danger" : undefined
              }
            >
              {percent.format(calls.errorRate)}
            </span>
          </Measure>
        </dl>
      )}
    </Card>
  );
}

function CircuitLine({ circuit }: { circuit: Circuit }) {
  const { origin, destination, state, calls, failures } = circuit;
  const appearance = state === null ? null : CIRCUIT_STATE[state];

  return (
    <div className="grid gap-1.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="font-mono wrap-anywhere">
          {PLATFORM_PROGRAM[origin].name} <span aria-hidden="true">→</span>
          <span className="sr-only">para</span>{" "}
          {PLATFORM_PROGRAM[destination].name}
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

function QueueLine({ load }: { load: QueueLoad }) {
  return (
    <div className="grid gap-3 text-sm">
      <div className="grid gap-0.5">
        <h3 className="font-mono font-medium wrap-anywhere">{load.queue}</h3>
        <p className="text-fg-muted">
          Lida pelo{" "}
          <span className="font-mono text-xs">
            {PLATFORM_SERVICE[load.service].name}
          </span>
          {load.readers === 0 && (
            <span className="text-warning">, que não está lendo agora</span>
          )}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Measure name="Prontas">{load.ready}</Measure>
        <Measure name="Em processamento">{load.processing}</Measure>
        <Measure name="Em nova tentativa">{load.retrying}</Measure>
        <Measure name="Na DLQ">
          {load.dead === 0 ? (
            0
          ) : (
            <TextLink
              to={EVENTS_PATH}
              className="text-danger"
              aria-label={`${load.dead} na DLQ de ${load.queue}: decidir o que fazer`}
            >
              {load.dead}
            </TextLink>
          )}
        </Measure>
      </dl>
    </div>
  );
}

function Measure({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-0.5">
      <dt className="text-xs text-fg-muted">{name}</dt>
      <dd className="font-semibold tabular-nums">{children}</dd>
    </div>
  );
}
