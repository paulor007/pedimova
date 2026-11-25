import { useState } from "react";
import { useLocation } from "react-router";

import { Card } from "../../components/ui/Card";
import { CardList } from "../../components/ui/CardList";
import {
  DataTable,
  type Column,
  type SortState,
} from "../../components/ui/DataTable";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { ORDER_STATUS, type OrderStatus } from "../../domain/orderStatus";
import { formatDateTime } from "../../lib/dates";
import { formatCents } from "../../lib/money";
import { sortRows } from "../../lib/sort";

type DemoOrder = {
  number: number;
  createdAt: string;
  customer: string;
  items: number;
  totalCents: number;
  payment: "PIX" | "Cartão";
  status: OrderStatus;
};

const DEMO_ORDERS: readonly DemoOrder[] = [
  {
    number: 1036,
    createdAt: "2026-10-13T16:02:00-03:00",
    customer: "Lucas Pereira Alves",
    items: 1,
    totalCents: 18900,
    payment: "PIX",
    status: "CANCELLED",
  },
  {
    number: 1037,
    createdAt: "2026-10-14T10:15:00-03:00",
    customer: "Cantina Bela Vista Ltda",
    items: 2,
    totalCents: 43980,
    payment: "Cartão",
    status: "CANCELLED",
  },
  {
    number: 1038,
    createdAt: "2026-10-15T09:12:00-03:00",
    customer: "Empório Serra Azul Ltda",
    items: 12,
    totalCents: 42480,
    payment: "PIX",
    status: "DELIVERED",
  },
  {
    number: 1039,
    createdAt: "2026-10-16T10:40:00-03:00",
    customer: "Cantina Bela Vista Ltda",
    items: 5,
    totalCents: 37470,
    payment: "Cartão",
    status: "SHIPPED",
  },
  {
    number: 1040,
    createdAt: "2026-10-17T15:05:00-03:00",
    customer: "Papelaria Ponto Final Ltda",
    items: 20,
    totalCents: 65800,
    payment: "Cartão",
    status: "CANCELLED",
  },
  {
    number: 1041,
    createdAt: "2026-10-18T08:47:00-03:00",
    customer: "Ana Beatriz Souza",
    items: 4,
    totalCents: 22250,
    payment: "PIX",
    status: "PICKING",
  },
  {
    number: 1042,
    createdAt: "2026-10-19T11:20:00-03:00",
    customer: "Empório Serra Azul Ltda",
    items: 6,
    totalCents: 146350,
    payment: "Cartão",
    status: "PAID",
  },
  {
    number: 1043,
    createdAt: "2026-10-19T14:18:00-03:00",
    customer: "Papelaria Ponto Final Ltda",
    items: 3,
    totalCents: 32880,
    payment: "PIX",
    status: "AWAITING_PAYMENT",
  },
  {
    number: 1044,
    createdAt: "2026-10-19T14:26:00-03:00",
    customer: "Ana Beatriz Souza",
    items: 1,
    totalCents: 21990,
    payment: "Cartão",
    status: "AWAITING_PAYMENT",
  },
];

function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { label, tone } = ORDER_STATUS[status];

  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}

const ORDER_COLUMNS: readonly Column<DemoOrder>[] = [
  {
    id: "number",
    header: "Pedido",
    cell: (order) => `#${order.number}`,
  },
  {
    id: "createdAt",
    header: "Criado em",
    cell: (order) => formatDateTime(order.createdAt),
    sortValue: (order) => Date.parse(order.createdAt),
  },
  {
    id: "customer",
    header: "Cliente",
    cell: (order) => order.customer,
  },
  {
    id: "items",
    header: "Itens",
    align: "end",
    cell: (order) => order.items,
  },
  {
    id: "total",
    header: "Total",
    align: "end",
    cell: (order) => formatCents(order.totalCents),
    sortValue: (order) => order.totalCents,
  },
  {
    id: "payment",
    header: "Pagamento",
    cell: (order) => order.payment,
  },
  {
    id: "status",
    header: "Situação",
    cell: (order) => <OrderStatusBadge status={order.status} />,
  },
];

/** Number, customer, total and situation: the four fields of the card. */
function OrderCard({ order }: { order: DemoOrder }) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold text-fg">#{order.number}</span>
        <OrderStatusBadge status={order.status} />
      </div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 text-fg-muted">{order.customer}</span>
        <span className="shrink-0 text-fg tabular-nums">
          {formatCents(order.totalCents)}
        </span>
      </div>
    </div>
  );
}

/** In the demo the row only marks the address; T06 comes in Etapa 7. */
function orderHref(order: DemoOrder) {
  return `#pedido-${order.number}`;
}

/** The same orders as a table on wide screens and as cards on phones. */
export function DataListSection() {
  const { hash } = useLocation();
  const [sort, setSort] = useState<SortState>({
    columnId: "createdAt",
    direction: "desc",
  });

  const sortColumn = ORDER_COLUMNS.find(
    (column) => column.id === sort.columnId,
  );
  const orders = sortColumn?.sortValue
    ? sortRows(DEMO_ORDERS, sortColumn.sortValue, sort.direction)
    : DEMO_ORDERS;

  const opened = hash.startsWith("#pedido-")
    ? hash.slice("#pedido-".length)
    : null;

  return (
    <section className="mt-12">
      <h2 className="text-xl font-semibold">Tabela e lista de cartões</h2>
      <p className="mt-1 text-sm text-fg-muted">
        Em telas largas, tabela com ordenação; nas menores, um cartão por
        pedido. O pedido inteiro é clicável.
      </p>

      <Card className="mt-6">
        <div className="hidden lg:block">
          <DataTable
            caption="Pedidos"
            columns={ORDER_COLUMNS}
            rows={orders}
            getRowKey={(order) => String(order.number)}
            getRowHref={orderHref}
            preventScrollReset
            sort={sort}
            onSortChange={setSort}
          />
        </div>

        <div className="lg:hidden">
          <CardList
            label="Pedidos"
            rows={orders}
            getRowKey={(order) => String(order.number)}
            getRowHref={orderHref}
            preventScrollReset
            renderCard={(order) => <OrderCard order={order} />}
          />
        </div>

        <p className="mt-4 text-sm text-fg-muted">
          {opened
            ? `Pedido aberto: #${opened}. Na tela real, abre o detalhe do pedido.`
            : "Clique num pedido: na tela real, ele abre o detalhe."}
        </p>
      </Card>
    </section>
  );
}
