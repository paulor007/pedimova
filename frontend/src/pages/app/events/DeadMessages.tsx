import { CircleCheck } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { LabBadge } from "../../../components/app/LabBadge";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { Skeleton } from "../../../components/ui/Skeleton";
import { TextLink } from "../../../components/ui/TextLink";
import { useToast } from "../../../components/ui/toast/useToast";
import { EVENT_TYPE, failureOf, PLATFORM_SERVICE } from "../../../domain/event";
import { shortLabCode } from "../../../domain/lab";
import { formatCount } from "../../../lib/count";
import { formatDateTime } from "../../../lib/dates";
import type {
  DeadMessage,
  DeadMessages as Messages,
} from "../../../services/eventService";
import { ServiceError } from "../../../services/serviceCall";
import { useServices } from "../../../services/servicesContext";
import { orderPath } from "../orders/orderPaths";
import { errorMessage } from "../records/errorMessage";
import { useListState } from "../records/listReturn";
import { PanelPart } from "../records/PanelPart";
import type { Fresh } from "../records/useFreshLoad";
import { eventPath } from "./eventPaths";

type Decision = "SEND_BACK" | "DISCARD";

const nameOf = ({ type }: DeadMessage) =>
  type === null ? "Mensagem sem tipo" : EVENT_TYPE[type].name;

/** As in "OrderShipped do pedido 1039". */
const subjectOf = (message: DeadMessage) =>
  message.orderNumber === null
    ? nameOf(message)
    : `${nameOf(message)} do pedido ${message.orderNumber}`;

type DeadMessagesProps = Readonly<{
  dead: Fresh<Messages>;
  /** A message left the queue, or was not there any more */
  onDecided: () => void;
}>;

/**
 * The messages that a service gave up, each one waiting for a person to send
 * it back or to discard it (RF28).
 */
export function DeadMessages({ dead, onDecided }: DeadMessagesProps) {
  const { events } = useServices();
  const toast = useToast();
  const listState = useListState();
  const sectionRef = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState<{
    decision: Decision;
    message: DeadMessage;
  } | null>(null);
  /** Kept while the window closes, so that its words do not change */
  const [asked, setAsked] = useState(asking);
  const [deciding, setDeciding] = useState(false);
  const [failure, setFailure] = useState<string>();

  function ask(decision: Decision, message: DeadMessage) {
    setFailure(undefined);
    setAsked({ decision, message });
    setAsking({ decision, message });
  }

  function done() {
    // The window gives the focus back to the button that opened it, which goes
    // away with its message.
    flushSync(() => setAsking(null));
    onDecided();
    sectionRef.current?.focus();
  }

  async function decide() {
    if (asking === null) {
      return;
    }
    const { decision, message } = asking;
    setDeciding(true);
    setFailure(undefined);
    try {
      if (decision === "SEND_BACK") {
        await events.sendBack(message);
        toast.success(
          `Mensagem devolvida ao ${PLATFORM_SERVICE[message.service].name}.`,
        );
      } else {
        await events.discard(message);
        toast.success("Mensagem descartada.");
      }
      done();
    } catch (error) {
      if (error instanceof ServiceError && error.kind === "NOT_FOUND") {
        // Someone decided first: there is nothing left to ask.
        toast.error(error.message);
        done();
      } else {
        setFailure(errorMessage(error, "Não foi possível fazer isso agora."));
      }
    } finally {
      setDeciding(false);
    }
  }

  const service = asked && PLATFORM_SERVICE[asked.message.service].name;
  const discards = asked?.decision === "DISCARD";

  return (
    <Card
      ref={sectionRef}
      tabIndex={-1}
      role="region"
      aria-labelledby="mensagens-com-falha"
      className="grid min-w-0 gap-4 outline-none"
    >
      <div className="grid gap-1">
        <h2 id="mensagens-com-falha" className="text-lg font-semibold">
          Mensagens com falha
        </h2>
        <p className="text-sm text-fg-muted">
          Na DLQ, a fila do que um serviço não conseguiu tratar. Cada uma espera
          uma decisão sua.
        </p>
      </div>

      <div>
        <PanelPart part={dead} placeholder={<Skeleton className="h-14" />}>
          {({ messages, total }) =>
            total === 0 ? (
              <p className="flex items-center gap-2 text-sm">
                <CircleCheck
                  aria-hidden="true"
                  className="size-4 shrink-0 text-success"
                />
                Nenhuma mensagem com falha agora.
              </p>
            ) : (
              <>
                <ul aria-label="Mensagens com falha" className="grid gap-3">
                  {messages.map((message) => (
                    <li
                      key={`${message.queue} ${message.key}`}
                      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-control border border-danger/40 bg-danger/5 px-4 py-3"
                    >
                      <div className="grid min-w-0 flex-1 basis-72 gap-1 text-sm wrap-anywhere">
                        <p>
                          <span className="font-mono font-medium">
                            {nameOf(message)}
                          </span>
                          {message.orderNumber !== null && (
                            <>
                              {" "}
                              do{" "}
                              <TextLink to={orderPath(message.orderNumber)}>
                                Pedido {message.orderNumber}
                              </TextLink>
                            </>
                          )}
                          {message.labSession && (
                            <>
                              {" "}
                              <LabBadge />
                            </>
                          )}
                        </p>
                        <p>
                          {failureOf(message)}, no{" "}
                          <span className="font-mono text-xs">
                            {PLATFORM_SERVICE[message.service].name}
                          </span>
                          .
                        </p>
                        <p className="text-fg-muted">
                          {message.diedAt &&
                            `Desde ${formatDateTime(message.diedAt)}`}
                          {message.diedAt && message.eventId && " · "}
                          {message.eventId && (
                            <TextLink
                              to={eventPath(message.eventId)}
                              state={listState}
                            >
                              Ver o evento
                            </TextLink>
                          )}
                        </p>
                      </div>
                      {message.reserved ? (
                        <p className="max-w-64 text-sm text-fg-muted">
                          Da sessão{" "}
                          <span className="font-mono text-xs">
                            {shortLabCode(message.labSession ?? "")}
                          </span>
                          , que está aberta em outro navegador: só ela decide.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2 max-sm:w-full">
                          <Button
                            variant="secondary"
                            className="max-sm:flex-1"
                            aria-label={`Reprocessar ${subjectOf(message)}`}
                            onClick={() => ask("SEND_BACK", message)}
                          >
                            Reprocessar
                          </Button>
                          <Button
                            variant="ghost"
                            className="max-sm:flex-1"
                            aria-label={`Descartar ${subjectOf(message)}`}
                            onClick={() => ask("DISCARD", message)}
                          >
                            Descartar
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {total > messages.length && (
                  <p className="mt-3 text-sm text-fg-muted">
                    Mostrando {messages.length} de{" "}
                    {formatCount(total, "mensagem", "mensagens")}. As outras
                    aparecem conforme estas saem.
                  </p>
                )}
              </>
            )
          }
        </PanelPart>
      </div>

      <ConfirmDialog
        open={asking !== null}
        title={
          asked
            ? `${discards ? "Descartar" : "Reprocessar"} ${subjectOf(asked.message)}?`
            : ""
        }
        description={
          discards ? (
            <>
              O <strong>{service}</strong> nunca vai tratar esta mensagem, e ela
              não pode ser recuperada.{" "}
              {asked.message.service === "NOTIFICATIONS"
                ? "O cliente não recebe este e-mail."
                : "O que ela mudaria nesse serviço não acontece."}{" "}
              A trilha guarda quem descartou e quando.
            </>
          ) : (
            <>
              A mensagem volta para a fila do <strong>{service}</strong>, que
              tenta de novo. Se o motivo da falha continuar, ela volta para a
              DLQ.
            </>
          )
        }
        confirmLabel={discards ? "Descartar mensagem" : "Reprocessar"}
        confirmingLabel={discards ? "Descartando…" : "Reprocessando…"}
        cancelLabel="Manter na DLQ"
        tone={discards ? "danger" : "primary"}
        confirming={deciding}
        error={failure}
        onConfirm={() => void decide()}
        onClose={() => setAsking(null)}
      />
    </Card>
  );
}
