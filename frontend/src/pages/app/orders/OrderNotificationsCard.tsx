import { Card } from "../../../components/ui/Card";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import {
  NOTIFICATION_KIND,
  NOTIFICATION_STATUS,
} from "../../../domain/notification";
import { MAX_SEND_ATTEMPTS } from "../../../domain/notificationRules";
import { formatCount } from "../../../lib/count";
import { formatDateTime } from "../../../lib/dates";
import type { NotificationRecord } from "../../../services/notificationService";
import type { OrderRecord } from "../../../services/orderService";
import { useOrderNotifications } from "./useOrderNotifications";

/** The e-mails the customer got about the order, or did not (RF25). */
export function OrderNotificationsCard({ order }: { order: OrderRecord }) {
  const { list, failed } = useOrderNotifications(order);

  return (
    <Card role="group" aria-label="Notificações" className="grid gap-4">
      <h2 className="text-lg font-semibold">Notificações</h2>
      {list === undefined ? (
        <p className="text-sm text-fg-muted">
          {failed
            ? "As notificações não puderam ser carregadas agora. Tentando de novo."
            : "Carregando as notificações…"}
        </p>
      ) : list.length === 0 ? (
        <p className="text-sm text-fg-muted">
          Nenhum e-mail até agora. O cliente recebe um quando o pedido é pago,
          enviado, entregue ou cancelado.
        </p>
      ) : (
        <ul className="grid gap-4">
          {list.map((mail) => (
            <li key={mail.id} className="grid gap-1 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="font-medium">
                  {NOTIFICATION_KIND[mail.kind].label}
                </span>
                <StatusBadge tone={NOTIFICATION_STATUS[mail.status].tone}>
                  {NOTIFICATION_STATUS[mail.status].label}
                </StatusBadge>
              </div>
              <p className="text-fg-muted">
                <Attempts mail={mail} />
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** When it was sent, or how the attempts are going (RN18). */
function Attempts({ mail }: { mail: NotificationRecord }) {
  const { status, attempts, nextTryAt, updatedAt } = mail;

  if (status === "SENT") {
    return (
      <>
        E-mail enviado em <Moment at={updatedAt} />
        {attempts > 1 && `, na ${attempts}ª tentativa`}.
      </>
    );
  }
  if (status === "FAILED") {
    return (
      <>
        O e-mail não saiu depois de{" "}
        {formatCount(attempts, "tentativa", "tentativas")}. O pedido segue
        normalmente.
      </>
    );
  }
  return (
    <>
      Tentativa {attempts} de {MAX_SEND_ATTEMPTS} sem sucesso.
      {nextTryAt && (
        <>
          {" "}
          A próxima é em <Moment at={nextTryAt} />.
        </>
      )}
    </>
  );
}

function Moment({ at }: { at: string }) {
  return <time dateTime={at}>{formatDateTime(at)}</time>;
}
