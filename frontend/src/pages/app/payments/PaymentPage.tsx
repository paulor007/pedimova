import { CircleAlert, RotateCw, SearchX } from "lucide-react";
import type { ReactNode } from "react";
import { useParams } from "react-router";

import { LabBadge } from "../../../components/app/LabBadge";
import { ScreenHeader } from "../../../components/app/ScreenHeader";
import { ScreenMessage } from "../../../components/app/ScreenMessage";
import { Button } from "../../../components/ui/Button";
import { ButtonLink } from "../../../components/ui/ButtonLink";
import { Card } from "../../../components/ui/Card";
import { Skeleton } from "../../../components/ui/Skeleton";
import { StateMessage } from "../../../components/ui/StateMessage";
import { TextLink } from "../../../components/ui/TextLink";
import { parseId } from "../../../domain/ids";
import { shortLabCode } from "../../../domain/lab";
import {
  DECLINE_REASON,
  PAYMENT_METHOD,
  type PaymentConfirmation,
  type ProviderAttempt,
} from "../../../domain/payment";
import { formatDateTime } from "../../../lib/dates";
import { formatCents } from "../../../lib/money";
import type { PaymentRecord } from "../../../services/paymentService";
import { useServices } from "../../../services/servicesContext";
import { orderPath } from "../orders/orderPaths";
import { BackToList } from "../records/BackToList";
import { errorMessage } from "../records/errorMessage";
import { useListReturn } from "../records/listReturn";
import { useLoad } from "../records/useLoad";
import { PaymentStatusBadge } from "./PaymentStatusBadge";
import { PAYMENTS_PATH } from "./paymentPaths";

const ATTEMPT_OUTCOME: Record<ProviderAttempt["outcome"], string> = {
  CREATED: "Cobrança criada",
  APPROVED: "Cartão aprovado",
  DECLINED: "Cartão recusado",
  TIMED_OUT: "Sem resposta",
  FAILED: "Resposta com erro",
  NOT_SENT: "Não enviada: o provedor vem falhando",
};

const CONFIRMATION_RESULT: Record<PaymentConfirmation["result"], string> = {
  APPROVED: "Pagamento recebido",
  DECLINED: "Pagamento recusado",
};

const CONFIRMATION_OUTCOME: Record<PaymentConfirmation["outcome"], string> = {
  PROCESSED: "Processada",
  DUPLICATE_IGNORED: "Ignorada: já processada",
  LATE_REFUNDED: "Chegou depois do fim do pedido: estornada",
};

/** T13: a payment, with each attempt, confirmation and refund (RF23). */
export function PaymentPage() {
  const { payments } = useServices();
  const back = useListReturn(PAYMENTS_PATH);
  const id = parseId<"Payment">(useParams().id ?? "");
  const loaded = useLoad(`payment ${id}`, (signal) =>
    id ? payments.get(id, { signal }) : Promise.resolve(null),
  );

  if (loaded.data === null) {
    return (
      <ScreenMessage
        icon={SearchX}
        overline="Pagamento não encontrado"
        title="Não encontramos este pagamento"
        actions={<ButtonLink to={back.to}>Ver pagamentos</ButtonLink>}
      >
        <p>O endereço pode ter sido digitado errado.</p>
      </ScreenMessage>
    );
  }

  return (
    <div className="grid gap-6" aria-busy={loaded.status === "loading"}>
      <BackToList path={PAYMENTS_PATH}>Voltar para pagamentos</BackToList>

      {loaded.data && <PaymentContent payment={loaded.data} />}

      {loaded.status === "error" && (
        <Card>
          <StateMessage
            role="alert"
            tone="danger"
            icon={CircleAlert}
            title={errorMessage(loaded.error)}
            action={
              <Button variant="secondary" onClick={loaded.reload}>
                <RotateCw aria-hidden="true" className="size-4" />
                Tentar de novo
              </Button>
            }
          >
            Confira a conexão e tente de novo.
          </StateMessage>
        </Card>
      )}

      {loaded.status === "loading" && (
        <>
          <p aria-live="polite" className="sr-only">
            Carregando o pagamento…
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

function PaymentContent({ payment }: { payment: PaymentRecord }) {
  const { charge, refund } = payment;

  return (
    <>
      <ScreenHeader
        module="payments"
        title={payment.shortId}
        badge={
          <>
            <PaymentStatusBadge status={payment.status} />
            {payment.labSession && <LabBadge />}
          </>
        }
      >
        <p className="text-sm text-fg-muted">
          Cobrança do{" "}
          <TextLink to={orderPath(payment.orderNumber)}>
            Pedido {payment.orderNumber}
          </TextLink>
          {payment.labSession && (
            <>
              , da sessão de laboratório{" "}
              <span className="font-mono text-xs">
                {shortLabCode(payment.labSession)}
              </span>
            </>
          )}
        </p>
      </ScreenHeader>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card highlighted className="grid min-w-0 gap-4">
          <h2 className="text-lg font-semibold">Cobrança</h2>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
            <Fact name="Forma">
              {PAYMENT_METHOD[payment.method].label}
              {charge?.cardLastDigits && ` final ${charge.cardLastDigits}`}
            </Fact>
            <Fact name="Valor">
              <span className="font-semibold tabular-nums">
                {formatCents(payment.amountCents)}
              </span>
            </Fact>
            {payment.declineReason && (
              <Fact name="Motivo">
                {DECLINE_REASON[payment.declineReason].label}
              </Fact>
            )}
            <Fact name="No provedor">
              {charge ? (
                <span className="font-mono text-xs">
                  {charge.providerChargeId}
                </span>
              ) : (
                "Nenhuma cobrança"
              )}
            </Fact>
            {charge?.expiresAt && (
              <Fact name="Prazo do PIX">
                {formatDateTime(charge.expiresAt)}
              </Fact>
            )}
            {charge?.pixCode && (
              <Fact name="Código PIX">
                <span className="font-mono text-xs break-all">
                  {charge.pixCode}
                </span>
              </Fact>
            )}
            <Fact name="Criado em">{formatDateTime(payment.createdAt)}</Fact>
            <Fact name="Atualizado em">
              {formatDateTime(payment.updatedAt)}
            </Fact>
          </dl>
        </Card>

        <div className="grid min-w-0 gap-6">
          <Card className="grid gap-4">
            <h2 className="text-lg font-semibold">Tentativas no provedor</h2>
            <Entries
              label="Tentativas no provedor"
              empty="O provedor ainda não foi chamado."
              entries={payment.attempts.map((attempt) => ({
                at: attempt.at,
                title: ATTEMPT_OUTCOME[attempt.outcome],
                detail:
                  attempt.responseTimeMs === null
                    ? null
                    : `Respondeu em ${attempt.responseTimeMs} ms`,
              }))}
            />
            {payment.status === "AWAITING_PROVIDER" &&
              payment.nextAttemptAt && (
                <p className="text-sm text-fg-muted">
                  Próxima tentativa: {formatDateTime(payment.nextAttemptAt)}.
                </p>
              )}
          </Card>

          {payment.method === "PIX" && (
            <Card className="grid gap-4">
              <h2 className="text-lg font-semibold">Confirmações recebidas</h2>
              <Entries
                label="Confirmações recebidas"
                empty="Nenhuma confirmação chegou."
                entries={payment.confirmations.map((confirmation) => ({
                  at: confirmation.receivedAt,
                  title: `${CONFIRMATION_RESULT[confirmation.result]}. ${CONFIRMATION_OUTCOME[confirmation.outcome]}`,
                  detail: (
                    <span className="font-mono text-xs break-all">
                      {confirmation.providerTransactionId}
                    </span>
                  ),
                }))}
              />
            </Card>
          )}

          {refund && (
            <Card className="grid gap-3">
              <h2 className="text-lg font-semibold">Estorno</h2>
              <p className="text-sm">
                <span className="font-semibold tabular-nums">
                  {formatCents(payment.amountCents)}
                </span>{" "}
                devolvidos em {formatDateTime(refund.at)}.
              </p>
              <p className="text-sm text-fg-muted">
                {refund.late
                  ? "O pagamento chegou depois do cancelamento do pedido."
                  : "O pedido já estava pago quando foi cancelado."}
              </p>
            </Card>
          )}
        </div>
      </div>
    </>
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

type Entry = Readonly<{ at: string; title: string; detail: ReactNode }>;

/** What happened, in order, each one with its moment. */
function Entries({
  label,
  empty,
  entries,
}: {
  label: string;
  empty: string;
  entries: readonly Entry[];
}) {
  if (entries.length === 0) {
    return <p className="text-sm text-fg-muted">{empty}</p>;
  }
  return (
    <ol aria-label={label} className="divide-y divide-line">
      {entries.map((entry, index) => (
        <li
          key={`${entry.at} ${index}`}
          className="grid gap-0.5 py-3 text-sm first:pt-0 last:pb-0"
        >
          <p className="font-medium text-fg">{entry.title}</p>
          <p className="text-fg-muted">
            <time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
          </p>
          {entry.detail && <p className="text-fg-muted">{entry.detail}</p>}
        </li>
      ))}
    </ol>
  );
}
