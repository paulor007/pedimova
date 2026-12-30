import { Card } from "../../../components/ui/Card";
import { ExternalLink } from "../../../components/ui/ExternalLink";
import { Skeleton } from "../../../components/ui/Skeleton";
import { TextLink } from "../../../components/ui/TextLink";
import { orderTracesUrl } from "../../../config/traces";
import { EVENT_TYPE, overallStatus } from "../../../domain/event";
import { formatExactDateTime } from "../../../lib/dates";
import type { OrderRecord } from "../../../services/orderService";
import { useServices } from "../../../services/servicesContext";
import { DeliveryStatusBadge } from "../events/DeliveryStatusBadge";
import {
  EVENTS_PAUSE_MS,
  eventPath,
  eventsOfOrderPath,
} from "../events/eventPaths";
import { PanelPart } from "../records/PanelPart";
import { useFreshLoad } from "../records/useFreshLoad";

/** What the services told each other about the order (T06, RF27). */
export function OrderEventsCard({ order }: { order: OrderRecord }) {
  const { events } = useServices();
  const { number } = order;
  const traces = orderTracesUrl(order);
  const trail = useFreshLoad(
    `events ${number}`,
    async (signal) =>
      // From the first to the last, as in the timeline of the order.
      (
        await events.list({ orderNumber: number }, { signal })
      ).items.toReversed(),
    EVENTS_PAUSE_MS,
  );

  return (
    <Card role="group" aria-label="Eventos do pedido" className="grid gap-4">
      <h2 className="text-lg font-semibold">Eventos do pedido</h2>
      <div>
        <PanelPart part={trail} placeholder={<Skeleton className="h-24" />}>
          {(told) =>
            told.length === 0 ? (
              <p className="text-sm text-fg-muted">
                Nenhum evento na trilha. O pedido pode ser de antes dela.
              </p>
            ) : (
              <ul className="grid gap-3">
                {told.map((event) => {
                  const status = overallStatus(event.deliveries);
                  return (
                    <li key={event.id} className="grid gap-0.5 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <TextLink to={eventPath(event.id)}>
                          <span className="font-mono text-xs">
                            {EVENT_TYPE[event.type].name}
                          </span>
                        </TextLink>
                        {status && <DeliveryStatusBadge status={status} />}
                      </div>
                      <time
                        dateTime={event.occurredAt}
                        className="text-xs text-fg-muted"
                      >
                        {formatExactDateTime(event.occurredAt)}
                      </time>
                    </li>
                  );
                })}
              </ul>
            )
          }
        </PanelPart>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <TextLink to={eventsOfOrderPath(number)}>Ver na trilha</TextLink>
        {traces && <ExternalLink href={traces}>Abrir no Jaeger</ExternalLink>}
      </p>
    </Card>
  );
}
