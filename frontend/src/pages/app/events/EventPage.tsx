import { CircleAlert, Copy, RotateCw, SearchX } from "lucide-react";
import type { ReactNode } from "react";
import { useParams } from "react-router";

import { ScreenHeader } from "../../../components/app/ScreenHeader";
import { ScreenMessage } from "../../../components/app/ScreenMessage";
import { Button } from "../../../components/ui/Button";
import { ButtonLink } from "../../../components/ui/ButtonLink";
import { Card } from "../../../components/ui/Card";
import { ExternalLink } from "../../../components/ui/ExternalLink";
import { Skeleton } from "../../../components/ui/Skeleton";
import { StateMessage } from "../../../components/ui/StateMessage";
import { TextLink } from "../../../components/ui/TextLink";
import { traceUrl } from "../../../config/traces";
import {
  EVENT_TYPE,
  failureOf,
  PLATFORM_SERVICE,
  type Delivery,
} from "../../../domain/event";
import { parseId } from "../../../domain/ids";
import { formatExactDateTime } from "../../../lib/dates";
import type { EventRecord } from "../../../services/eventService";
import { useServices } from "../../../services/servicesContext";
import { orderPath } from "../orders/orderPaths";
import { BackToList } from "../records/BackToList";
import { errorMessage } from "../records/errorMessage";
import { useListReturn } from "../records/listReturn";
import { UpToDate } from "../records/UpToDate";
import { useCopy } from "../records/useCopy";
import { useFreshLoad } from "../records/useFreshLoad";
import { DeliveryStatusBadge } from "./DeliveryStatusBadge";
import { EVENTS_PATH, EVENTS_PAUSE_MS } from "./eventPaths";

/** T14: an event, with what it says and how each service treated it (RF27). */
export function EventPage() {
  const { events } = useServices();
  const back = useListReturn(EVENTS_PATH);
  const id = parseId<"Event">(useParams().id ?? "");
  const loaded = useFreshLoad(
    `event ${id}`,
    (signal) => (id ? events.get(id, { signal }) : Promise.resolve(null)),
    EVENTS_PAUSE_MS,
  );
  const event = loaded.value;

  if (event === null) {
    return (
      <ScreenMessage
        icon={SearchX}
        overline="Evento não encontrado"
        title="Não encontramos este evento"
        actions={<ButtonLink to={back.to}>Ver eventos</ButtonLink>}
      >
        <p>
          O endereço pode ter sido digitado errado, ou o evento é de antes da
          trilha existir.
        </p>
      </ScreenMessage>
    );
  }

  return (
    <div className="grid gap-6" aria-busy={event === undefined}>
      <BackToList path={EVENTS_PATH}>Voltar para eventos</BackToList>

      {event && (
        <EventContent event={event} failing={loaded.error !== undefined} />
      )}

      {!event && loaded.error !== undefined && (
        <Card>
          <StateMessage
            role="alert"
            tone="danger"
            icon={CircleAlert}
            title={errorMessage(loaded.error)}
            action={
              <Button
                variant="secondary"
                loading={loaded.retrying}
                onClick={loaded.retry}
              >
                <RotateCw aria-hidden="true" className="size-4" />
                Tentar de novo
              </Button>
            }
          >
            Confira a conexão e tente de novo.
          </StateMessage>
        </Card>
      )}

      {!event && loaded.error === undefined && (
        <>
          <p aria-live="polite" className="sr-only">
            Carregando o evento…
          </p>
          <Card className="grid gap-4">
            <Skeleton className="h-6 w-64 max-w-full" />
            <Skeleton className="h-24 w-full" />
          </Card>
        </>
      )}
    </div>
  );
}

function EventContent({
  event,
  failing,
}: {
  event: EventRecord;
  failing: boolean;
}) {
  const copy = useCopy();
  const { name, label } = EVENT_TYPE[event.type];
  const content = JSON.stringify(event.content, null, 2);

  return (
    <>
      <ScreenHeader
        module="events"
        title={name}
        action={<UpToDate failing={failing} />}
      >
        <p className="text-sm text-fg-muted">
          {label}
          {event.orderNumber !== null && (
            <>
              :{" "}
              <TextLink to={orderPath(event.orderNumber)}>
                Pedido {event.orderNumber}
              </TextLink>
            </>
          )}
        </p>
      </ScreenHeader>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid min-w-0 gap-6">
          <Card className="grid min-w-0 gap-4">
            <h2 className="text-lg font-semibold">Evento</h2>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
              <Fact name="Origem">
                <span className="font-mono text-xs">
                  {PLATFORM_SERVICE[event.source].name}
                </span>
              </Fact>
              <Fact name="Data e hora">
                <Moment at={event.occurredAt} />
              </Fact>
              <Fact name="Identificador">
                <span className="font-mono text-xs">{event.id}</span>
              </Fact>
              <Fact name="Rastreamento">
                {event.traceId === null ? (
                  "Este evento não foi rastreado."
                ) : (
                  <>
                    <span className="font-mono text-xs">{event.traceId}</span>
                    <TraceLink traceId={event.traceId} />
                  </>
                )}
              </Fact>
            </dl>
          </Card>

          <Card className="grid min-w-0 gap-4">
            <h2 className="text-lg font-semibold">Processamento</h2>
            <ul className="divide-y divide-line">
              {event.deliveries.map((delivery) => (
                <li
                  key={delivery.queue}
                  className="grid gap-1 py-3 text-sm first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <span className="font-mono">
                      {PLATFORM_SERVICE[delivery.service].name}
                    </span>
                    <DeliveryStatusBadge status={delivery.status} />
                  </div>
                  <DeliveryDetail delivery={delivery} />
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card highlighted className="grid min-w-0 gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Conteúdo</h2>
            <Button
              variant="secondary"
              onClick={() =>
                void copy(
                  content,
                  "Conteúdo copiado.",
                  "Não foi possível copiar. Selecione o texto e copie.",
                )
              }
            >
              <Copy aria-hidden="true" className="size-4" />
              Copiar
            </Button>
          </div>
          <pre
            tabIndex={0}
            role="region"
            aria-label="Conteúdo do evento"
            className="overflow-x-auto rounded-control border border-line bg-canvas p-4 font-mono text-xs leading-relaxed"
          >
            {content}
          </pre>
          <p className="text-sm text-fg-muted">
            Os dados do cliente não são guardados na trilha: no lugar deles
            aparece <span className="font-mono text-xs">[omitido]</span>.
          </p>
        </Card>
      </div>
    </>
  );
}

function DeliveryDetail({ delivery }: { delivery: Delivery }) {
  const { status, reason, attempts, nextTryAt, updatedAt } = delivery;
  const { decidedBy, decidedAt } = delivery;

  return (
    <div className="grid gap-1 text-fg-muted">
      {status === "WAITING" && (
        <p>O serviço ainda não disse que tratou este evento.</p>
      )}
      {status === "PROCESSED" && (
        <p>
          Em <Moment at={updatedAt} />
        </p>
      )}
      {status === "RETRYING" && reason !== null && (
        <p>
          {failureOf({ reason, attempts })}.
          {nextTryAt && (
            <>
              {" "}
              A próxima é em <Moment at={nextTryAt} />.
            </>
          )}
        </p>
      )}
      {status === "DEAD" && (
        <p>
          {failureOf({ reason, attempts })}, desde <Moment at={updatedAt} />.{" "}
          <TextLink to={EVENTS_PATH}>Decidir o que fazer</TextLink>
        </p>
      )}
      {decidedBy !== null && decidedAt !== null && (
        <p>
          {status === "DISCARDED" ? "Descartado" : "Reprocessado"} por{" "}
          {decidedBy} em <Moment at={decidedAt} />.
        </p>
      )}
    </div>
  );
}

/** Where Jaeger shows the calls around the event, when the screens can reach it. */
function TraceLink({ traceId }: { traceId: string }) {
  const trace = traceUrl(traceId);
  return (
    trace && (
      <>
        <br />
        <ExternalLink href={trace}>Abrir no Jaeger</ExternalLink>
      </>
    )
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-fg-muted max-sm:-mb-2">{name}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </>
  );
}

function Moment({ at }: { at: string }) {
  return <time dateTime={at}>{formatExactDateTime(at)}</time>;
}
