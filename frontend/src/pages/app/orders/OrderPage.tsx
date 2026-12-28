import {
  CircleAlert,
  PackageCheck,
  PackageOpen,
  RotateCw,
  SearchX,
  Truck,
  X,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useParams } from "react-router";

import { useSession } from "../../../auth/useSession";
import { ScreenHeader } from "../../../components/app/ScreenHeader";
import { ScreenMessage } from "../../../components/app/ScreenMessage";
import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { ButtonLink } from "../../../components/ui/ButtonLink";
import { Card } from "../../../components/ui/Card";
import { ExternalLink } from "../../../components/ui/ExternalLink";
import { Skeleton } from "../../../components/ui/Skeleton";
import { StateMessage } from "../../../components/ui/StateMessage";
import { TextLink } from "../../../components/ui/TextLink";
import { useToast } from "../../../components/ui/toast/useToast";
import { orderTracesUrl } from "../../../config/traces";
import { CANCELLATION_REASON, type OrderItem } from "../../../domain/order";
import { allowedActions, type OrderAction } from "../../../domain/orderRules";
import { ORDER_STATUS } from "../../../domain/orderStatus";
import { can } from "../../../domain/permissions";
import { formatCount } from "../../../lib/count";
import { formatDateTime } from "../../../lib/dates";
import { formatCents } from "../../../lib/money";
import type { OrderDetail } from "../../../services/orderService";
import { useServices } from "../../../services/servicesContext";
import { BackToList } from "../records/BackToList";
import { errorMessage } from "../records/errorMessage";
import { useListReturn } from "../records/listReturn";
import { CancelOrderDialog } from "./CancelOrderDialog";
import { DeliveryStepDialog } from "./DeliveryStepDialog";
import { OrderNotificationsCard } from "./OrderNotificationsCard";
import { OrderPaymentCard } from "./OrderPaymentCard";
import { OrderStatusBadge } from "./OrderStatusBadge";
import { OrderTimeline } from "./OrderTimeline";
import { ORDERS_PATH } from "./orderPaths";
import { useLiveOrder } from "./useLiveOrder";
import { useOrderChange } from "./useOrderChange";

const ACTION_BUTTON: Record<OrderAction, { icon: LucideIcon; label: string }> =
  {
    START_PICKING: { icon: PackageOpen, label: "Iniciar separação" },
    SHIP: { icon: Truck, label: "Marcar como enviado" },
    DELIVER: { icon: PackageCheck, label: "Confirmar entrega" },
    CANCEL: { icon: X, label: "Cancelar pedido" },
  };

const STEP_DONE = {
  SHIP: (number: number) => `Pedido ${number} enviado.`,
  DELIVER: (number: number) => `Entrega do pedido ${number} confirmada.`,
};

const CHANGED = "A situação deste pedido mudou. Confira antes de continuar.";

/** The number in the address, or null when it is not one. */
function readNumber(text: string | undefined): number | null {
  return text !== undefined && /^[1-9]\d{0,14}$/.test(text)
    ? Number(text)
    : null;
}

/** T06: an order, that changes in front of the person (RF14, RF17). */
export function OrderPage() {
  const number = readNumber(useParams().numero);
  const back = useListReturn(ORDERS_PATH);
  // The Estoquista sees the orders, but not their payments.
  const withPayment = can(useSession().profile, "payments:view");
  const live = useLiveOrder(number, { withPayment });
  const { detail, error, reload } = live;

  if (detail === null) {
    return (
      <ScreenMessage
        icon={SearchX}
        overline="Pedido não encontrado"
        title="Não encontramos este pedido"
        actions={<ButtonLink to={back.to}>Ver pedidos</ButtonLink>}
      >
        <p>O endereço pode ter sido digitado errado.</p>
      </ScreenMessage>
    );
  }

  return (
    <div className="grid gap-6" aria-busy={detail === undefined && !error}>
      <BackToList path={ORDERS_PATH}>Voltar para pedidos</BackToList>

      {detail ? (
        <OrderContent {...live} key={detail.order.id} detail={detail} />
      ) : error ? (
        <Card>
          <StateMessage
            role="alert"
            tone="danger"
            icon={CircleAlert}
            title={errorMessage(error)}
            action={
              <Button variant="secondary" onClick={reload}>
                <RotateCw aria-hidden="true" className="size-4" />
                Tentar de novo
              </Button>
            }
          >
            Confira a conexão e tente de novo.
          </StateMessage>
        </Card>
      ) : (
        <>
          <p aria-live="polite" className="sr-only">
            Carregando o pedido…
          </p>
          <Card className="grid gap-4">
            <Skeleton className="h-6 w-64 max-w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </Card>
        </>
      )}
    </div>
  );
}

type OrderContentProps = ReturnType<typeof useLiveOrder> & {
  detail: OrderDetail;
};

function OrderContent({
  detail,
  payment,
  paymentFailed,
  error,
  following,
  reload,
  accept,
}: OrderContentProps) {
  const { order } = detail;
  const session = useSession();
  const toast = useToast();
  /** What the person is being asked about, if anything */
  const [asking, setAsking] = useState<OrderAction | null>(null);
  /** A change asked here found the order already changed (RN23) */
  const [outdated, setOutdated] = useState(false);
  const historyRef = useRef<HTMLDivElement>(null);

  function lookAgain() {
    setOutdated(true);
    reload();
  }

  function changed(next: OrderDetail, message: string) {
    // The button that was pressed is gone; the focus goes to what the
    // change left.
    flushSync(() => accept(next));
    historyRef.current?.focus();
    toast.success(message);
  }

  const { orders } = useServices();
  const picking = useOrderChange(lookAgain);

  async function startPicking() {
    setOutdated(false);
    const picked = await picking.change(
      () => orders.startPicking(order),
      "Não foi possível mudar o pedido agora.",
    );
    if (picked) {
      changed(picked, `Separação do pedido ${order.number} iniciada.`);
    }
  }

  const actions = allowedActions(order, session.profile);
  const asked = asking !== null && actions.includes(asking) ? asking : null;
  const buttons = actions.map((action) => {
    const { icon: Icon, label } = ACTION_BUTTON[action];
    return (
      <Button
        key={action}
        variant={action === "CANCEL" ? "secondary" : "primary"}
        className="max-lg:w-full"
        loading={action === "START_PICKING" && picking.changing}
        onClick={() => {
          if (action === "START_PICKING") {
            void startPicking();
          } else {
            setOutdated(false);
            picking.forget();
            setAsking(action);
          }
        }}
      >
        <Icon aria-hidden="true" className="size-4" />
        {label}
      </Button>
    );
  });

  return (
    <>
      <ScreenHeader
        module="orders"
        title={`Pedido ${order.number}`}
        badge={<OrderStatusBadge status={order.status} />}
        action={
          <div className="hidden flex-row-reverse gap-3 lg:flex">{buttons}</div>
        }
      >
        <p className="text-sm text-fg-muted">
          Criado em{" "}
          <time dateTime={order.createdAt}>
            {formatDateTime(order.createdAt)}
          </time>
        </p>
        {following && (
          <p className="flex items-center gap-2 text-sm text-fg-muted">
            <span
              aria-hidden="true"
              className={
                error
                  ? "size-2 rounded-full bg-warning"
                  : "size-2 rounded-full bg-success motion-safe:animate-pulse"
              }
            />
            {error
              ? "Sem atualização agora; tentando de novo"
              : "Atualizado agora"}
          </p>
        )}
      </ScreenHeader>

      {/* Always present, so a new situation is read aloud */}
      <p aria-live="polite" className="sr-only">
        Situação do pedido: {ORDER_STATUS[order.status].label}
      </p>

      {outdated && asked === null && (
        <Alert tone="warning" role="alert">
          {CHANGED}
        </Alert>
      )}
      {picking.failure && !outdated && (
        <Alert tone="danger" role="alert">
          {picking.failure}
        </Alert>
      )}

      {order.cancellationReason && (
        <Alert
          tone={
            order.cancellationReason === "USER_REQUEST" ? "info" : "warning"
          }
          title="Pedido cancelado"
        >
          {CANCELLATION_REASON[order.cancellationReason].label}
          {order.cancellationReason === "INSUFFICIENT_STOCK" &&
            ": nenhum item foi separado."}
        </Alert>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-6">
          <Card highlighted className="grid min-w-0 gap-4">
            <h2 className="text-lg font-semibold">Itens</h2>
            <OrderItems items={order.items} totalCents={order.totalCents} />
          </Card>

          <Card
            ref={historyRef}
            tabIndex={-1}
            className="grid gap-5 outline-none"
          >
            <h2 className="text-lg font-semibold">Linha do tempo</h2>
            <OrderTimeline entries={order.timeline} />
          </Card>
        </div>

        <div className="grid gap-6">
          <Card className="grid gap-2">
            <h2 className="text-lg font-semibold">Cliente</h2>
            <p className="wrap-anywhere">
              {can(session.profile, "customers:view") ? (
                <TextLink to={`/app/clientes/${order.customer.id}`}>
                  {order.customer.name}
                </TextLink>
              ) : (
                order.customer.name
              )}
            </p>
          </Card>

          {(order.status === "SHIPPED" || order.status === "DELIVERED") && (
            <Card role="group" aria-label="Entrega" className="grid gap-2">
              <h2 className="text-lg font-semibold">Entrega</h2>
              {order.trackingCode ? (
                <p className="text-sm">
                  <span className="text-fg-muted">Código de rastreio: </span>
                  <span className="font-mono wrap-anywhere">
                    {order.trackingCode}
                  </span>
                </p>
              ) : (
                <p className="text-sm text-fg-muted">
                  Enviado sem código de rastreio.
                </p>
              )}
            </Card>
          )}

          <OrderPaymentCard
            order={order}
            payment={payment}
            failed={paymentFailed}
            profile={session.profile}
            onAsked={reload}
          />

          <OrderNotificationsCard order={order} />

          {session.profile === "ADMIN" && (
            <Card className="grid gap-2">
              <h2 className="text-lg font-semibold">Rastreamento</h2>
              <p className="text-sm text-fg-muted">
                O caminho do pedido pelos serviços, enquanto o Jaeger o guarda.
              </p>
              <p className="text-sm">
                <ExternalLink href={orderTracesUrl(order)}>
                  Abrir no Jaeger
                </ExternalLink>
              </p>
            </Card>
          )}
        </div>
      </div>

      {/* On phones, what can be done now stays at hand */}
      {actions.length > 0 && (
        <div className="sticky bottom-0 z-10 -mx-6 grid gap-3 border-t border-line bg-canvas p-4 md:-mx-10 lg:hidden">
          {buttons}
        </div>
      )}

      {/* A question goes away with the order it can no longer be asked about */}
      {actions.includes("CANCEL") && (
        <CancelOrderDialog
          open={asked === "CANCEL"}
          order={order}
          onClose={() => setAsking(null)}
          onCancelled={(next) =>
            changed(next, `Pedido ${order.number} cancelado.`)
          }
          onOutdated={lookAgain}
        />
      )}
      {(["SHIP", "DELIVER"] as const).map(
        (step) =>
          actions.includes(step) && (
            <DeliveryStepDialog
              key={step}
              step={step}
              open={asked === step}
              order={order}
              onClose={() => setAsking(null)}
              onDone={(next) => changed(next, STEP_DONE[step](order.number))}
              onOutdated={lookAgain}
            />
          ),
      )}
    </>
  );
}

/** What was ordered, with the price of the moment of the order (RN03). */
function OrderItems({
  items,
  totalCents,
}: {
  items: readonly OrderItem[];
  totalCents: number;
}) {
  return (
    <>
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <li
            key={item.productId}
            className="flex items-start justify-between gap-4 py-3 first:pt-0"
          >
            <div className="min-w-0 wrap-anywhere">
              <p>
                <TextLink to={`/app/produtos/${item.productId}`}>
                  {item.productName}
                </TextLink>
              </p>
              <p className="text-sm text-fg-muted">
                <span className="font-mono text-xs">{item.sku}</span> ·{" "}
                <span className="whitespace-nowrap tabular-nums">
                  {formatCount(item.quantity, "unidade", "unidades")} ×{" "}
                  {formatCents(item.unitPriceCents)}
                </span>
              </p>
            </div>
            <span className="shrink-0 font-medium tabular-nums">
              {formatCents(item.quantity * item.unitPriceCents)}
            </span>
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between gap-4 border-t border-line pt-4">
        <span className="text-sm text-fg-muted">
          Total de {formatCount(items.length, "produto", "produtos")}
        </span>
        <span className="text-xl font-semibold tabular-nums">
          {formatCents(totalCents)}
        </span>
      </p>
    </>
  );
}
