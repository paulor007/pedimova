import { SearchX, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLocation } from "react-router";

import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { CardList } from "../../components/ui/CardList";
import {
  DataTable,
  type Column,
  type SortState,
} from "../../components/ui/DataTable";
import { FilterChips } from "../../components/ui/FilterChips";
import { Pagination } from "../../components/ui/Pagination";
import { SelectField } from "../../components/ui/SelectField";
import { Sheet } from "../../components/ui/Sheet";
import { StateMessage } from "../../components/ui/StateMessage";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { TextField } from "../../components/ui/TextField";
import {
  ORDER_STATUS,
  ORDER_STATUSES,
  type OrderStatus,
} from "../../domain/orderStatus";
import { formatCount } from "../../lib/count";
import { formatDateTime } from "../../lib/dates";
import { formatCents } from "../../lib/money";
import { paginate } from "../../lib/pagination";
import { isOneOf } from "../../lib/searchParams";
import { sortRows, type SortDirection } from "../../lib/sort";
import { normalizeText } from "../../lib/text";
import {
  ORDER_SORT_COLUMNS,
  useOrderFilters,
  type OrderSortColumn,
} from "./useOrderFilters";

/** T04 shows 20 per page; 5 here, so the nine orders fill two pages. */
const PAGE_SIZE = 5;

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

const STATUS_OPTIONS = ORDER_STATUSES.map((status) => ({
  value: status,
  label: ORDER_STATUS[status].label,
}));

type SortOption = {
  value: string;
  label: string;
  sortColumn: OrderSortColumn;
  direction: SortDirection;
};

/** Order choices for phones, where there are no table headers to click. */
const SORT_OPTIONS: readonly SortOption[] = [
  {
    value: "createdAt-desc",
    label: "Mais recentes primeiro",
    sortColumn: "createdAt",
    direction: "desc",
  },
  {
    value: "createdAt-asc",
    label: "Mais antigos primeiro",
    sortColumn: "createdAt",
    direction: "asc",
  },
  {
    value: "total-desc",
    label: "Maior total primeiro",
    sortColumn: "total",
    direction: "desc",
  },
  {
    value: "total-asc",
    label: "Menor total primeiro",
    sortColumn: "total",
    direction: "asc",
  },
];

/** An order passes when it has one of the situations and contains the search. */
function matches(
  order: DemoOrder,
  term: string,
  statuses: readonly OrderStatus[],
) {
  const statusMatches =
    statuses.length === 0 || statuses.includes(order.status);
  const searchMatches =
    term === "" ||
    String(order.number).includes(term) ||
    normalizeText(order.customer).includes(term);

  return statusMatches && searchMatches;
}

/**
 * The complete list: search, situations, order and page live in the page
 * address; on phones, situations and order open in a sheet.
 */
export function DataListSection() {
  const { hash, search } = useLocation();
  const searchRef = useRef<HTMLInputElement>(null);
  const { filters, update, clear } = useOrderFilters();

  // The sheet edits a draft; the list only changes on "Aplicar".
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draftStatuses, setDraftStatuses] = useState<OrderStatus[]>([]);
  const [draftSort, setDraftSort] = useState("");

  // The sheet belongs to narrow screens. If the screen widens while it is
  // open (a tablet turned sideways), it closes and the wide filters take over.
  useEffect(() => {
    if (!sheetOpen) {
      return;
    }

    const wide = window.matchMedia("(min-width: 64rem)");

    function closeOnWide() {
      if (wide.matches) {
        // Closes at once, so the search can take the focus that the hidden
        // "Filtros" button can no longer hold.
        flushSync(() => setSheetOpen(false));
        searchRef.current?.focus();
      }
    }

    wide.addEventListener("change", closeOnWide);
    return () => wide.removeEventListener("change", closeOnWide);
  }, [sheetOpen]);

  const term = normalizeText(filters.search);

  const filtered = DEMO_ORDERS.filter((order) =>
    matches(order, term, filters.statuses),
  );
  const sortColumn = ORDER_COLUMNS.find(
    (column) => column.id === filters.sortColumn,
  );
  const sorted = sortColumn?.sortValue
    ? sortRows(filtered, sortColumn.sortValue, filters.direction)
    : filtered;
  const current = paginate(sorted, filters.page, PAGE_SIZE);

  const summary =
    current.total === 0
      ? "Nenhum pedido encontrado."
      : `Mostrando ${current.first}–${current.last} de ${formatCount(current.total, "pedido", "pedidos")}`;

  const opened = hash.startsWith("#pedido-")
    ? hash.slice("#pedido-".length)
    : null;

  /** In the demo the row only marks the address, keeping the filters. */
  function orderHref(order: DemoOrder) {
    return `${search}#pedido-${order.number}`;
  }

  function handleSortChange(sort: SortState) {
    if (isOneOf(sort.columnId, ORDER_SORT_COLUMNS)) {
      update({ sortColumn: sort.columnId, direction: sort.direction });
    }
  }

  function clearFilters() {
    clear();
    // The button that was pressed may disappear; focus goes to the search.
    searchRef.current?.focus();
  }

  function openSheet() {
    setDraftStatuses(filters.statuses);
    setDraftSort(`${filters.sortColumn}-${filters.direction}`);
    setSheetOpen(true);
  }

  function applySheet() {
    const option =
      SORT_OPTIONS.find((item) => item.value === draftSort) ?? SORT_OPTIONS[0];

    update({
      statuses: draftStatuses,
      sortColumn: option.sortColumn,
      direction: option.direction,
    });
    setSheetOpen(false);
  }

  return (
    <section id="listas" className="mt-12">
      <h2 className="text-xl font-semibold">Tabela, cartões e filtros</h2>
      <p className="mt-1 text-sm text-fg-muted">
        Busca, situações, ordem e página ficam no endereço: o link pode ser
        compartilhado e o Voltar desfaz cada mudança.
      </p>

      <Card className="mt-6 grid gap-5">
        <div className="grid gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-40 flex-1 lg:max-w-sm">
              <TextField
                ref={searchRef}
                label="Buscar pedido"
                name="busca"
                type="search"
                placeholder="Número ou cliente"
                value={filters.search}
                onChange={(event) =>
                  update({ search: event.target.value }, { typing: true })
                }
              />
            </div>

            <Button
              variant="secondary"
              onClick={openSheet}
              className="lg:hidden"
            >
              <SlidersHorizontal aria-hidden="true" className="size-4" />
              Filtros
              {filters.statuses.length > 0 && ` (${filters.statuses.length})`}
            </Button>
          </div>

          <div className="hidden items-end justify-between gap-4 lg:flex">
            <FilterChips
              legend="Situação"
              options={STATUS_OPTIONS}
              selected={filters.statuses}
              onChange={(statuses) => update({ statuses })}
            />

            {(term !== "" || filters.statuses.length > 0) && (
              <Button
                variant="ghost"
                onClick={clearFilters}
                className="shrink-0"
              >
                Limpar filtros
              </Button>
            )}
          </div>
        </div>

        {current.total === 0 ? (
          <div className="rounded-card border border-line">
            <StateMessage
              icon={SearchX}
              title="Nenhum resultado para esses filtros"
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Limpar filtros
                </Button>
              }
            >
              Mude a busca ou as situações escolhidas.
            </StateMessage>
          </div>
        ) : (
          <>
            <div className="hidden lg:block">
              <DataTable
                caption="Pedidos"
                columns={ORDER_COLUMNS}
                rows={current.items}
                getRowKey={(order) => String(order.number)}
                getRowHref={orderHref}
                preventScrollReset
                sort={{
                  columnId: filters.sortColumn,
                  direction: filters.direction,
                }}
                onSortChange={handleSortChange}
              />
            </div>

            <div className="lg:hidden">
              <CardList
                label="Pedidos"
                rows={current.items}
                getRowKey={(order) => String(order.number)}
                getRowHref={orderHref}
                preventScrollReset
                renderCard={(order) => <OrderCard order={order} />}
              />
            </div>
          </>
        )}

        <Pagination
          page={current.page}
          pageCount={current.pageCount}
          summary={summary}
          onPageChange={(page) => update({ page })}
        />

        <p className="text-sm text-fg-muted">
          {opened
            ? `Pedido aberto: #${opened}. Na tela real, abre o detalhe do pedido.`
            : "Clique num pedido: na tela real, ele abre o detalhe."}
        </p>
      </Card>

      <Sheet
        open={sheetOpen}
        title="Filtros"
        onClose={() => setSheetOpen(false)}

        footer={
          <>
            {/* Like "Limpar filtros": the order is not a filter, so it stays */}
            <Button variant="secondary" onClick={() => setDraftStatuses([])}>
              Limpar
            </Button>
            <Button onClick={applySheet}>Aplicar</Button>
          </>
        }
      >
        <div className="grid gap-6">
          <FilterChips
            legend="Situação"
            options={STATUS_OPTIONS}
            selected={draftStatuses}
            onChange={setDraftStatuses}
          />

          <SelectField
            label="Ordenar por"
            name="ordem"
            options={SORT_OPTIONS}
            value={draftSort}
            onChange={(event) => setDraftSort(event.target.value)}
          />
        </div>
      </Sheet>
    </section>
  );
}
