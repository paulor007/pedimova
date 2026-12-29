import type { ReactNode } from "react";
import { Link } from "react-router";

import { Skeleton } from "../../../components/ui/Skeleton";
import { TextLink } from "../../../components/ui/TextLink";
import { formatCount } from "../../../lib/count";
import { useServices } from "../../../services/servicesContext";
import { EVENTS_PATH } from "../events/eventPaths";
import { BELOW_MINIMUM_PATH } from "../inventory/inventoryPaths";
import { orderPath } from "../orders/orderPaths";
import { TimeLeft } from "../payments/TimeLeft";
import { PanelPart } from "../records/PanelPart";
import { useFreshLoad } from "../records/useFreshLoad";

/** How long before its deadline a PIX asks for attention; it lasts 15 minutes. */
const SOON_MS = 5 * 60_000;
/** The products that need stock can be many: these, and the way to all. */
const PRODUCTS_SHOWN = 5;

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h4 className="mb-2 text-sm font-medium text-fg-muted">{title}</h4>
      {children}
    </div>
  );
}

function Line({ children }: { children: ReactNode }) {
  return (
    <li className="relative flex items-start gap-3 rounded-control border border-line bg-surface-raised/30 px-4 py-2.5 text-sm">
      <span
        aria-hidden="true"
        className="mt-1.5 size-2 shrink-0 rounded-full bg-warning"
      />
      <span className="grid min-w-0 gap-0.5 wrap-anywhere">{children}</span>
    </li>
  );
}

const WAITING = <Skeleton className="h-14" />;

/** The PIX that nobody paid yet and are about to expire (RN10). */
export function ExpiringCharges() {
  const { payments } = useServices();
  const charges = useFreshLoad("expiring", async (signal) => {
    const { items } = await payments.list(
      {
        statuses: ["AWAITING_PAYMENT"],
        methods: ["PIX"],
        // Those of the lab always are, and only their session decides.
        lab: false,
        sortColumn: "expiresAt",
        direction: "asc",
      },
      { signal },
    );
    const now = Date.now();
    return items.flatMap(({ id, orderNumber, expiresAt }) => {
      const left = expiresAt === null ? 0 : Date.parse(expiresAt) - now;
      return expiresAt !== null && left > 0 && left <= SOON_MS
        ? [{ id, orderNumber, expiresAt }]
        : [];
    });
  });

  return (
    <Topic title="Cobranças PIX perto de expirar">
      <PanelPart part={charges} placeholder={WAITING}>
        {(expiring) =>
          expiring.length === 0 ? (
            <p className="text-sm text-fg">Nenhuma agora.</p>
          ) : (
            <ul className="grid gap-2">
              {expiring.map(({ id, orderNumber, expiresAt }) => (
                <Line key={id}>
                  <Link
                    to={orderPath(orderNumber)}
                    className="font-medium text-fg after:absolute after:inset-0 after:rounded-control hover:text-accent"
                  >
                    PIX do pedido {orderNumber}
                  </Link>
                  <span className="text-fg-muted">
                    vence em <TimeLeft until={expiresAt} />
                  </span>
                </Line>
              ))}
            </ul>
          )
        }
      </PanelPart>
    </Topic>
  );
}

/** The products below the minimum or out of stock (RF11). */
export function LowStock() {
  const { inventory } = useServices();
  const products = useFreshLoad("low stock", (signal) =>
    inventory.balances(
      { belowMinimum: true, sortColumn: "available", direction: "asc" },
      { signal },
    ),
  );

  return (
    <Topic title="Produtos abaixo do mínimo">
      <PanelPart part={products} placeholder={WAITING}>
        {({ items, total }) =>
          total === 0 ? (
            <p className="text-sm text-fg">Nenhum agora.</p>
          ) : (
            <>
              <ul className="grid gap-2">
                {items.slice(0, PRODUCTS_SHOWN).map((product) => (
                  <Line key={product.productId}>
                    <span className="text-fg">{product.name}</span>
                    <span className="text-fg-muted tabular-nums">
                      {formatCount(
                        product.available,
                        "disponível",
                        "disponíveis",
                      )}{" "}
                      · mínimo {product.minimum}
                    </span>
                  </Line>
                ))}
              </ul>
              <TextLink
                to={BELOW_MINIMUM_PATH}
                className="mt-3 inline-block text-sm"
              >
                {total > PRODUCTS_SHOWN
                  ? `Ver os ${formatCount(total, "produto", "produtos")}`
                  : "Ver no estoque"}
              </TextLink>
            </>
          )
        }
      </PanelPart>
    </Topic>
  );
}

/** The messages that a service gave up, which wait for a person (RF28). */
export function DeadLetters() {
  const { events } = useServices();
  const waiting = useFreshLoad("dead letters", (signal) =>
    events.countDeadMessages({ signal }),
  );

  return (
    <Topic title="Mensagens com falha entre os serviços">
      <PanelPart part={waiting} placeholder={WAITING}>
        {(total) =>
          total === 0 ? (
            <p className="text-sm text-fg">Nenhuma agora.</p>
          ) : (
            <ul>
              <Line>
                <Link
                  to={EVENTS_PATH}
                  className="font-medium text-fg after:absolute after:inset-0 after:rounded-control hover:text-accent"
                >
                  {formatCount(total, "mensagem", "mensagens")} na DLQ
                </Link>
                <span className="text-fg-muted">
                  {total === 1
                    ? "Espera ser reprocessada ou descartada"
                    : "Esperam ser reprocessadas ou descartadas"}
                </span>
              </Line>
            </ul>
          )
        }
      </PanelPart>
    </Topic>
  );
}
