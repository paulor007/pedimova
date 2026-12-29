import { Copy, Smartphone } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { TextLink } from "../../../components/ui/TextLink";
import { useToast } from "../../../components/ui/toast/useToast";
import { shortLabCode } from "../../../domain/lab";
import { PAYMENT_METHOD } from "../../../domain/payment";
import type { UserProfile } from "../../../domain/userProfile";
import { formatDateTime } from "../../../lib/dates";
import { formatCents } from "../../../lib/money";
import type { OrderRecord } from "../../../services/orderService";
import type { PaymentRecord } from "../../../services/paymentService";
import { useServices } from "../../../services/servicesContext";
import { useLabSession } from "../lab/labSessionContext";
import { PaymentStatusBadge } from "../payments/PaymentStatusBadge";
import { SimulatedQrCode } from "../payments/SimulatedQrCode";
import { TimeLeft } from "../payments/TimeLeft";
import { paymentPath } from "../payments/paymentPaths";
import { errorMessage } from "../records/errorMessage";
import { useCopy } from "../records/useCopy";
import type { OrderPayment } from "./useLiveOrder";

type OrderPaymentCardProps = {
  order: OrderRecord;
  payment: OrderPayment;
  /** The payments did not answer the last time */
  failed: boolean;
  profile: UserProfile;
  /** Something was asked here that will change the payment */
  onAsked: () => void;
};

/** How an order is paid: the PIX to pay now, or what came of it (T06). */
export function OrderPaymentCard({
  order,
  payment,
  failed,
  profile,
  onAsked,
}: OrderPaymentCardProps) {
  const waiting =
    order.status === "PENDING" || order.status === "AWAITING_PAYMENT";

  return (
    <Card role="group" aria-label="Pagamento" className="grid gap-4">
      <h2 className="text-lg font-semibold">Pagamento</h2>
      <dl className="grid gap-2 text-sm">
        <Fact name="Forma">
          {PAYMENT_METHOD[order.paymentMethod].label}
          {payment?.charge?.cardLastDigits &&
            ` final ${payment.charge.cardLastDigits}`}
        </Fact>
        <Fact name="Valor">
          <span className="font-semibold tabular-nums">
            {formatCents(order.totalCents)}
          </span>
        </Fact>
        {payment && (
          <Fact name="Situação">
            <PaymentStatusBadge status={payment.status} />
          </Fact>
        )}
      </dl>

      {payment === undefined && failed && (
        <p className="text-sm text-fg-muted">
          O pagamento não pôde ser carregado agora. Tentando de novo.
        </p>
      )}
      {payment === null && waiting && (
        <p className="text-sm text-fg-muted">
          A cobrança ainda não foi criada.
        </p>
      )}
      {payment && (
        <>
          <PaymentNow
            // Another charge would start from nothing.
            key={payment.id}
            order={order}
            payment={payment}
            canSimulate={profile === "ADMIN"}
            onAsked={onAsked}
          />
          <p className="text-sm">
            <TextLink to={paymentPath(payment.id)}>
              Ver o pagamento {payment.shortId}
            </TextLink>
          </p>
        </>
      )}
    </Card>
  );
}

/** The value goes under its name on a phone too narrow for the two. */
function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
      <dt className="text-fg-muted">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

type PaymentNowProps = {
  order: OrderRecord;
  payment: PaymentRecord;
  canSimulate: boolean;
  onAsked: () => void;
};

/** What there is to do, or to know, about the payment now. */
function PaymentNow({ order, payment, canSimulate, onAsked }: PaymentNowProps) {
  const cancelled = order.status === "CANCELLED";

  if (payment.status === "REFUNDED" && payment.refund) {
    return (
      <p className="text-sm text-fg-muted">
        Devolvido por inteiro em {formatDateTime(payment.refund.at)}.
      </p>
    );
  }
  if (cancelled && payment.status === "APPROVED") {
    return (
      <Alert tone="info">
        O valor está sendo devolvido. O provedor confirma em instantes.
      </Alert>
    );
  }
  if (cancelled) {
    return null;
  }
  if (payment.status === "AWAITING_PROVIDER") {
    return (
      <Alert tone="warning" title="O provedor ainda não respondeu">
        A plataforma pede a cobrança de novo sozinha, por até 10 minutos. Sem
        resposta, o pedido é cancelado e o estoque volta a ficar disponível.
      </Alert>
    );
  }
  if (payment.status === "AWAITING_PAYMENT" && payment.charge?.pixCode) {
    return (
      <PixToPay
        payment={payment}
        pixCode={payment.charge.pixCode}
        expiresAt={payment.charge.expiresAt}
        canSimulate={canSimulate}
        onAsked={onAsked}
      />
    );
  }
  return null;
}

type PixToPayProps = Omit<PaymentNowProps, "order"> & {
  pixCode: string;
  expiresAt: string | null;
};

/** The code of a PIX, until when it can be paid and, for a demonstration, how. */
function PixToPay({
  payment,
  pixCode,
  expiresAt,
  canSimulate,
  onAsked,
}: PixToPayProps) {
  const { payments } = useServices();
  const labSession = useLabSession();
  const toast = useToast();
  const copy = useCopy();
  const [paying, setPaying] = useState(false);
  const [paid, setPaid] = useState(false);
  const payingRef = useRef(false);
  const boxRef = useRef<HTMLDivElement>(null);
  // What is of the lab is only of the browser that made it (RN27).
  const ofAnotherSession =
    payment.labSession !== null && payment.labSession !== labSession?.code;

  async function pay() {
    // One at a time: a second click waits for the first.
    if (payingRef.current) {
      return;
    }
    payingRef.current = true;
    setPaying(true);
    try {
      await payments.simulatePayment(payment.id);
      // The button goes away, and the focus stays in what it was about.
      boxRef.current?.focus();
      setPaid(true);
    } catch (error) {
      toast.error(errorMessage(error, "Não foi possível pagar agora."));
    } finally {
      payingRef.current = false;
      setPaying(false);
      onAsked();
    }
  }

  return (
    <div ref={boxRef} tabIndex={-1} className="grid gap-4 outline-none">
      <SimulatedQrCode text={pixCode} />
      <div className="grid gap-2">
        <p className="text-sm font-medium">PIX copia e cola</p>
        <p className="rounded-control border border-line bg-canvas p-3 font-mono text-xs break-all">
          {pixCode}
        </p>
        <Button
          variant="secondary"
          onClick={() =>
            void copy(
              pixCode,
              "Código PIX copiado.",
              "Não foi possível copiar o código. Selecione-o na tela e copie.",
            )
          }
        >
          <Copy aria-hidden="true" className="size-4" />
          Copiar código
        </Button>
      </div>

      {expiresAt && (
        <p className="text-sm text-fg-muted">
          Tempo restante: <TimeLeft until={expiresAt} />. O código vale até{" "}
          <time dateTime={expiresAt}>{formatDateTime(expiresAt)}</time>; depois,
          o pedido é cancelado.
        </p>
      )}

      {canSimulate && ofAnotherSession && (
        <p className="border-t border-line pt-4 text-sm text-fg-muted">
          Este PIX é da sessão de laboratório{" "}
          <span className="font-mono text-xs">
            {shortLabCode(payment.labSession!)}
          </span>
          : só o navegador que a abriu pode pagá-lo no simulador.
        </p>
      )}
      {canSimulate &&
        !ofAnotherSession &&
        (paid ? (
          <p role="status" className="text-sm text-fg">
            Pagamento enviado. A confirmação do provedor chega em instantes.
          </p>
        ) : (
          <div className="grid gap-2 border-t border-line pt-4">
            <Button
              loading={paying}
              loadingText="Pagando…"
              onClick={() => void pay()}
            >
              <Smartphone aria-hidden="true" className="size-4" />
              Pagar no simulador
            </Button>
            <p className="text-xs text-fg-muted">
              Demonstração: faz o papel do cliente que paga. Nenhum dinheiro se
              move.
            </p>
          </div>
        ))}
    </div>
  );
}
