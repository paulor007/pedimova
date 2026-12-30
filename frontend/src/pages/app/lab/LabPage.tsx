import { ChevronDown, FlaskConical, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { ScreenHeader } from "../../../components/app/ScreenHeader";
import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { ButtonLink } from "../../../components/ui/ButtonLink";
import { Card } from "../../../components/ui/Card";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { Skeleton } from "../../../components/ui/Skeleton";
import { TextLink } from "../../../components/ui/TextLink";
import { useToast } from "../../../components/ui/toast/useToast";
import { shortLabCode, type Lab, type LabSession } from "../../../domain/lab";
import { cn } from "../../../lib/cn";
import { formatCount } from "../../../lib/count";
import { formatTime } from "../../../lib/dates";
import { useServices } from "../../../services/servicesContext";
import { EVENTS_PATH } from "../events/eventPaths";
import { CircuitLine } from "../monitoring/CircuitLine";
import { MONITORING_PATH } from "../monitoring/monitoringPaths";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import { NEW_ORDER_PATH, orderPath } from "../orders/orderPaths";
import { TimeLeft } from "../payments/TimeLeft";
import { errorMessage } from "../records/errorMessage";
import { PanelPart } from "../records/PanelPart";
import { useFreshLoad } from "../records/useFreshLoad";
import { LabFaults } from "./LabFaults";
import { LAB_SCENARIOS, type LabScenario } from "./labScenarios";
import { LabSimulator } from "./LabSimulator";

const LAB_PAUSE_MS = 5_000;
/** The orders of a session are few; the rest is in the list of orders. */
const ORDERS_SHOWN = 6;

/** T16: breaks something on purpose, and shows the platform recover (RF30). */
export function LabPage() {
  const { lab } = useServices();
  const placeRef = useRef<HTMLDivElement>(null);
  const found = useFreshLoad(
    "lab",
    (signal) => lab.now({ signal }),
    LAB_PAUSE_MS,
  );
  const waiting = found.value === undefined && found.error === undefined;
  /** This browser started a session, which is about to show */
  const expected = waiting && lab.started();

  /** A session started or ended: its button goes away, the focus stays here. */
  function moved() {
    placeRef.current?.focus();
    found.retry();
  }

  return (
    <div className="grid gap-6" aria-busy={found.value === undefined}>
      <ScreenHeader
        module="lab"
        action={
          (found.value?.session || expected) && (
            <ButtonLink
              to={NEW_ORDER_PATH}
              className={cn(expected && "invisible")}
            >
              <Plus aria-hidden="true" className="size-4" />
              Criar pedido de teste
            </ButtonLink>
          )
        }
      >
        <p className="max-w-2xl text-fg-muted">
          Provoque uma falha de propósito e veja a plataforma se recuperar, sem
          atrapalhar os pedidos de mais ninguém.
        </p>
      </ScreenHeader>

      <div ref={placeRef} tabIndex={-1} className="grid gap-6 outline-none">
        <PanelPart
          part={found}
          placeholder={<Skeleton className="h-64 rounded-card" />}
        >
          {(now) =>
            now.session === null ? (
              <Invitation lab={now} onStarted={moved} />
            ) : (
              <Session
                key={now.session.code}
                lab={now}
                session={now.session}
                onEnded={moved}
                onChanged={found.retry}
              />
            )
          }
        </PanelPart>
      </div>

      {/* After the session, whose size is only known once it comes */}
      {!waiting && <Scenarios />}
    </div>
  );
}

const placesOf = ({ inUse, places }: Lab) =>
  `${inUse} de ${formatCount(places, "sessão", "sessões")} em uso`;

type InvitationProps = Readonly<{ lab: Lab; onStarted: () => void }>;

/** Without a session: what one is for, and whether there is a place. */
function Invitation({ lab: now, onStarted }: InvitationProps) {
  const { lab } = useServices();
  const toast = useToast();
  const [starting, setStarting] = useState(false);
  const [failure, setFailure] = useState<string>();
  const full = now.inUse >= now.places;

  async function start() {
    setStarting(true);
    setFailure(undefined);
    try {
      const { code } = await lab.start();
      toast.success(`Sessão ${shortLabCode(code)} iniciada.`);
      onStarted();
    } catch (error) {
      setFailure(errorMessage(error, "Não foi possível iniciar a sessão."));
    } finally {
      setStarting(false);
    }
  }

  return (
    <Card highlighted className="grid justify-items-start gap-4">
      <span className="flex size-11 items-center justify-center rounded-control bg-(--domain)/10 text-(--domain)">
        <FlaskConical aria-hidden="true" className="size-5" />
      </span>
      <div className="grid max-w-2xl gap-2">
        <h2 className="text-lg font-semibold">
          Inicie uma sessão de laboratório
        </h2>
        <p className="text-sm text-fg-muted">
          A sessão é deste navegador. As falhas que você ligar valem só para os
          pedidos criados nela, que aparecem para todos com a marca Laboratório.
          Ela termina sozinha depois de 30 minutos sem uso.
        </p>
        <p className="text-sm">{placesOf(now)}.</p>
      </div>
      {full && (
        <Alert tone="warning" title="Todas as vagas estão ocupadas">
          {now.nextPlaceAt
            ? `A próxima abre até as ${formatTime(Date.parse(now.nextPlaceAt))}, ou antes, se alguém encerrar. `
            : ""}
          Esta tela se atualiza sozinha.
        </Alert>
      )}
      {failure && (
        <Alert tone="danger" role="alert">
          {failure}
        </Alert>
      )}
      {!full && (
        <Button
          loading={starting}
          loadingText="Iniciando…"
          onClick={() => void start()}
        >
          Iniciar sessão
        </Button>
      )}
    </Card>
  );
}

type SessionProps = Readonly<{
  lab: Lab;
  session: LabSession;
  onEnded: () => void;
  onChanged: () => void;
}>;

/** With a session: what it broke, and what is happening to its orders. */
function Session({ lab, session, onEnded, onChanged }: SessionProps) {
  return (
    <>
      <SessionCard lab={lab} session={session} onEnded={onEnded} />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="grid min-w-0 gap-6">
          <LabFaults session={session} onChanged={onChanged} />
          <SessionCircuit code={session.code} />
        </div>
        <div className="grid min-w-0 gap-6">
          <LabSimulator code={session.code} />
          <SessionOrders code={session.code} />
        </div>
      </div>
    </>
  );
}

type SessionCardProps = Omit<SessionProps, "onChanged">;

function SessionCard({ lab: now, session, onEnded }: SessionCardProps) {
  const { lab } = useServices();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [ending, setEnding] = useState(false);
  const [failure, setFailure] = useState<string>();
  const name = shortLabCode(session.code);

  async function end() {
    setEnding(true);
    setFailure(undefined);
    try {
      await lab.end();
      // The window gives the focus back to its button, which goes away.
      flushSync(() => setAsking(false));
      toast.success(`Sessão ${name} encerrada.`);
      onEnded();
    } catch (error) {
      setFailure(errorMessage(error, "Não foi possível encerrar a sessão."));
    } finally {
      setEnding(false);
    }
  }

  return (
    <Card
      highlighted
      role="region"
      aria-labelledby="sessao"
      className="grid gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid min-w-0 gap-1">
          <h2 id="sessao" className="text-lg font-semibold">
            Sessão <span className="font-mono">{name}</span>
          </h2>
          <p className="text-sm text-fg-muted wrap-anywhere">
            Iniciada às {formatTime(Date.parse(session.startedAt))} por{" "}
            {session.startedBy}. {placesOf(now)}.
          </p>
          <p className="text-sm text-fg-muted">
            Encerra sozinha em <TimeLeft until={session.endsAt} />, se ninguém
            usar.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            setFailure(undefined);
            setAsking(true);
          }}
        >
          Encerrar sessão
        </Button>
      </div>
      <Alert tone="info">
        As falhas valem só para os pedidos criados nesta sessão. Os pedidos dos
        outros seguem normais. O estoque é o mesmo para todos: um pedido de
        teste usa unidades de verdade.
      </Alert>

      <ConfirmDialog
        open={asking}
        title={`Encerrar a sessão ${name}?`}
        description="As falhas são desligadas agora, e a vaga fica livre. Os pedidos da sessão continuam na plataforma com a marca Laboratório, mas o PIX que não foi pago expira."
        confirmLabel="Encerrar sessão"
        confirmingLabel="Encerrando…"
        cancelLabel="Manter sessão"
        tone="primary"
        confirming={ending}
        error={failure}
        onConfirm={() => void end()}
        onClose={() => setAsking(false)}
      />
    </Card>
  );
}

/** The circuit breaker of the session, apart from the one of everybody (RN28). */
function SessionCircuit({ code }: { code: string }) {
  const { lab } = useServices();
  const circuit = useFreshLoad(
    `circuit of ${code}`,
    (signal) => lab.circuit({ signal }),
    LAB_PAUSE_MS,
  );

  return (
    <Card
      role="region"
      aria-labelledby="circuito"
      className="grid min-w-0 gap-4"
    >
      <h2 id="circuito" className="text-lg font-semibold">
        Circuit breaker da sessão
      </h2>
      <div>
        <PanelPart part={circuit} placeholder={<Skeleton className="h-12" />}>
          {(now) => <CircuitLine circuit={now} />}
        </PanelPart>
      </div>
      <p className="text-sm">
        <TextLink to={MONITORING_PATH}>Comparar no monitoramento</TextLink>
      </p>
    </Card>
  );
}

function SessionOrders({ code }: { code: string }) {
  const { orders } = useServices();
  const made = useFreshLoad(
    `orders of ${code}`,
    (signal) => orders.list({ labSession: code }, { signal }),
    LAB_PAUSE_MS,
  );

  return (
    <Card
      role="region"
      aria-labelledby="pedidos"
      className="grid min-w-0 gap-4"
    >
      <h2 id="pedidos" className="text-lg font-semibold">
        Pedidos da sessão
      </h2>
      <div>
        <PanelPart part={made} placeholder={<Skeleton className="h-20" />}>
          {({ items, total }) =>
            total === 0 ? (
              <p className="text-sm">
                Nenhum ainda.{" "}
                <TextLink to={NEW_ORDER_PATH}>Crie o primeiro</TextLink> e
                acompanhe daqui.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {items.slice(0, ORDERS_SHOWN).map((order) => (
                    <li
                      key={order.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-sm first:pt-0 last:pb-0"
                    >
                      <TextLink to={orderPath(order.number)}>
                        Pedido {order.number}
                      </TextLink>
                      <OrderStatusBadge status={order.status} />
                    </li>
                  ))}
                </ul>
                {total > ORDERS_SHOWN && (
                  <p className="mt-3 text-sm text-fg-muted">
                    Mostrando os {ORDERS_SHOWN} mais novos de {total}.
                  </p>
                )}
              </>
            )
          }
        </PanelPart>
      </div>
      <p className="text-sm">
        <TextLink to={EVENTS_PATH}>Ver os eventos e a DLQ</TextLink>
      </p>
    </Card>
  );
}

function Scenarios() {
  return (
    <section aria-labelledby="cenarios" className="grid gap-4">
      <div className="grid gap-1">
        <h2 id="cenarios" className="text-lg font-semibold">
          Cenários guiados
        </h2>
        <p className="text-sm text-fg-muted">
          O que fazer, passo a passo, e o que deve acontecer.
        </p>
      </div>
      <ul className="grid items-start gap-3 lg:grid-cols-2">
        {LAB_SCENARIOS.map((scenario) => (
          <li key={scenario.title} className="min-w-0">
            <Scenario scenario={scenario} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Scenario({ scenario }: { scenario: LabScenario }) {
  return (
    <details className="group rounded-card border border-line bg-surface">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium hover:text-accent sm:px-6 [&::-webkit-details-marker]:hidden">
        {scenario.title}
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="grid gap-3 border-t border-line px-4 py-4 text-sm sm:px-6">
        <ol className="grid list-decimal gap-1.5 pl-5">
          {scenario.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="text-fg-muted">
          <span className="font-medium text-fg">Resultado esperado: </span>
          {scenario.expected}
        </p>
      </div>
    </details>
  );
}
