import type { IsoDateTime, StatusTone } from "./common";

/**
 * What one service tells the others (RF27). The names are the technical ones,
 * which the screens of the platform show on purpose.
 */
export const EVENT_TYPE = {
  ORDER_CREATED: { name: "OrderCreated", label: "Pedido criado" },
  STOCK_RESERVED: { name: "StockReserved", label: "Estoque separado" },
  STOCK_REJECTED: { name: "StockRejected", label: "Estoque insuficiente" },
  PAYMENT_REQUESTED: { name: "PaymentRequested", label: "Cobrança pedida" },
  PAYMENT_APPROVED: { name: "PaymentApproved", label: "Pagamento aprovado" },
  PAYMENT_DECLINED: { name: "PaymentDeclined", label: "Pagamento recusado" },
  PAYMENT_EXPIRED: { name: "PaymentExpired", label: "PIX expirado" },
  ORDER_PAID: { name: "OrderPaid", label: "Pedido pago" },
  ORDER_SHIPPED: { name: "OrderShipped", label: "Pedido enviado" },
  ORDER_DELIVERED: { name: "OrderDelivered", label: "Pedido entregue" },
  ORDER_CANCELLED: { name: "OrderCancelled", label: "Pedido cancelado" },
  REFUND_COMPLETED: { name: "RefundCompleted", label: "Estorno feito" },
  PRODUCT_CREATED: { name: "ProductCreated", label: "Produto cadastrado" },
  PRODUCT_UPDATED: { name: "ProductUpdated", label: "Produto alterado" },
  PRODUCT_DELETED: { name: "ProductDeleted", label: "Produto excluído" },
} as const;

export type EventType = keyof typeof EVENT_TYPE;

export const EVENT_TYPES = Object.keys(EVENT_TYPE) as EventType[];

/** The services, by the names they have in the code and in the containers. */
export const PLATFORM_SERVICE = {
  MASTERDATA: { name: "masterdata-service" },
  INVENTORY: { name: "inventory-service" },
  ORDERS: { name: "order-service" },
  PAYMENTS: { name: "payment-service" },
  NOTIFICATIONS: { name: "notification-service" },
  OPS: { name: "ops-service" },
} as const;

export type PlatformService = keyof typeof PLATFORM_SERVICE;

/**
 * How an event stands in a service that receives it. DEAD: the service gave
 * it up, and the message waits in the dead letter queue for a person.
 */
export type DeliveryStatus =
  "WAITING" | "RETRYING" | "PROCESSED" | "DEAD" | "DISCARDED";

export const DELIVERY_STATUS: Record<
  DeliveryStatus,
  { label: string; tone: StatusTone }
> = {
  WAITING: { label: "Aguardando", tone: "neutral" },
  RETRYING: { label: "Em nova tentativa", tone: "warning" },
  PROCESSED: { label: "Processado", tone: "success" },
  DEAD: { label: "Na DLQ", tone: "danger" },
  DISCARDED: { label: "Descartado", tone: "neutral" },
};

export const DELIVERY_STATUSES = Object.keys(
  DELIVERY_STATUS,
) as DeliveryStatus[];

/** An event in one of the services that receive it. */
export type Delivery = Readonly<{
  queue: string;
  service: PlatformService;
  status: DeliveryStatus;
  /** How many times the service tried; null when it did not count them */
  attempts: number | null;
  nextTryAt: IsoDateTime | null;
  /** Why it failed, as a code of the service; null when it did not fail */
  reason: string | null;
  updatedAt: IsoDateTime;
  /** Who sent it back or discarded it, if anyone did */
  decidedBy: string | null;
  decidedAt: IsoDateTime | null;
}>;

/** From the one that needs a person to the one that needs nobody. */
const BY_URGENCY: readonly DeliveryStatus[] = [
  "DEAD",
  "RETRYING",
  "WAITING",
  "DISCARDED",
  "PROCESSED",
];

/** How an event stands as a whole: as in the service where it is worst. */
export function overallStatus(
  deliveries: readonly Pick<Delivery, "status">[],
): DeliveryStatus | null {
  return (
    BY_URGENCY.find((status) =>
      deliveries.some((delivery) => delivery.status === status),
    ) ?? null
  );
}

/** What a service says of a failure, in the words of the screen. */
const FAILURE = new Map(
  Object.entries({
    NotificationGivenUpException: "Falha ao enviar o e-mail",
    MailNotSentException: "O servidor de e-mail não aceitou a mensagem",
    RetryNotKeptException: "A próxima tentativa não pôde ser agendada",
    ReceiptNotKeptException: "O RabbitMQ não confirmou o registro",
    CannotCreateTransactionException: "O banco do serviço não respondeu",
    PSQLException: "O banco do serviço recusou ou não respondeu",
    StreamReadException: "O conteúdo da mensagem não pôde ser lido",
    UnrecognizedPropertyException: "O conteúdo da mensagem não pôde ser lido",
    InvalidFormatException: "O conteúdo da mensagem não pôde ser lido",
    MismatchedInputException: "O conteúdo da mensagem não pôde ser lido",
  }),
);

/** Why a message failed; a code nobody described yet is shown as it is. */
export function failureOf({
  reason,
  attempts,
}: Pick<Delivery, "reason" | "attempts">): string {
  const what =
    reason === null
      ? "O serviço não disse o motivo"
      : (FAILURE.get(reason) ?? `Erro no serviço (${reason})`);
  return attempts === null
    ? what
    : `${what}, em ${attempts} ${attempts === 1 ? "tentativa" : "tentativas"}`;
}
