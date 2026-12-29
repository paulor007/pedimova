import {
  CircleAlert,
  Plus,
  RotateCw,
  SearchX,
  ShoppingCart,
  X,
} from "lucide-react";
import { useRef } from "react";

import { useSession } from "../../../auth/useSession";
import { LabBadge } from "../../../components/app/LabBadge";
import { ScreenHeader } from "../../../components/app/ScreenHeader";
import { Button } from "../../../components/ui/Button";
import { ButtonLink } from "../../../components/ui/ButtonLink";
import { Card } from "../../../components/ui/Card";
import { CardList } from "../../../components/ui/CardList";
import {
  DataTable,
  type Column,
  type SortState,
} from "../../../components/ui/DataTable";
import { DateField } from "../../../components/ui/DateField";
import { FilterChips } from "../../../components/ui/FilterChips";
import { IconButton } from "../../../components/ui/IconButton";
import { Pagination } from "../../../components/ui/Pagination";
import { SelectField } from "../../../components/ui/SelectField";
import { StateMessage } from "../../../components/ui/StateMessage";
import { TextField } from "../../../components/ui/TextField";
import { parseId, type CustomerId } from "../../../domain/ids";
import {
  ORDER_STATUS,
  ORDER_STATUSES,
  type OrderStatus,
} from "../../../domain/orderStatus";
import { PAYMENT_METHOD } from "../../../domain/payment";
import { can } from "../../../domain/permissions";
import { formatCount } from "../../../lib/count";
import {
  formatDateTime,
  isCalendarDay,
  startOfDay,
  startOfNextDay,
} from "../../../lib/dates";
import { formatCents } from "../../../lib/money";
import {
  isOneOf,
  readChoice,
  readChoices,
  readPage,
} from "../../../lib/searchParams";
import type { SortDirection } from "../../../lib/sort";
import {
  ORDER_SORT_COLUMNS,
  type OrderSortColumn,
  type OrderSummary,
} from "../../../services/orderService";
import { useServices } from "../../../services/servicesContext";
import { ListSkeleton } from "../records/ListSkeleton";
import { errorMessage } from "../records/errorMessage";
import { useListState } from "../records/listReturn";
import { useListAddress } from "../records/useListAddress";
import { useLoad } from "../records/useLoad";
import { useSearchBox } from "../records/useSearchBox";
import { CustomerPicker } from "./CustomerPicker";
import { OrderStatusBadge } from "./OrderStatusBadge";
import { NEW_ORDER_PATH, orderPath } from "./orderPaths";

const DIRECTIONS = ["desc", "asc"] as const;

/** Where an order comes from: the shop, or a session of the lab (RN27). */
const ORIGINS = ["comum", "laboratorio"] as const;
type Origin = (typeof ORIGINS)[number];
const ORIGIN_OPTIONS = [
  { value: "comum", label: "Comuns" },
  { value: "laboratorio", label: "Do laboratório" },
] satisfies { value: Origin; label: string }[];

type OrderFilters = {
  /** Part of the number */
  search: string;
  statuses: readonly OrderStatus[];
  origins: readonly Origin[];
  /** Days, both of them included; "" for no limit */
  from: string;
  until: string;
  customerId: CustomerId | null;
  sortColumn: OrderSortColumn;
  direction: SortDirection;
  page: number;
};

function readDay(params: URLSearchParams, key: string): string {
  const day = params.get(key) ?? "";
  return isCalendarDay(day) ? day : "";
}

function readFilters(params: URLSearchParams): OrderFilters {
  return {
    search: params.get("busca") ?? "",
    statuses: readChoices(params, "situacao", ORDER_STATUSES),
    origins: readChoices(params, "origem", ORIGINS),
    from: readDay(params, "de"),
    until: readDay(params, "ate"),
    customerId: parseId<"Customer">(params.get("cliente") ?? ""),
    sortColumn: readChoice(params, "ordem", ORDER_SORT_COLUMNS, "createdAt"),
    direction: readChoice(params, "sentido", DIRECTIONS, "desc"),
    page: readPage(params),
  };
}

// Defaults stay out of the address, to keep links short.
function writeFilters(filters: OrderFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search.trim() !== "") params.set("busca", filters.search);
  for (const status of filters.statuses) params.append("situacao", status);
  for (const origin of filters.origins) params.append("origem", origin);
  if (filters.from !== "") params.set("de", filters.from);
  if (filters.until !== "") params.set("ate", filters.until);
  if (filters.customerId) params.set("cliente", filters.customerId);
  if (filters.sortColumn !== "createdAt") {
    params.set("ordem", filters.sortColumn);
  }
  if (filters.direction !== "desc") params.set("sentido", filters.direction);
  if (filters.page > 1) params.set("pagina", String(filters.page));
  return params;
}

const NO_FILTERS = {
  search: "",
  statuses: [],
  origins: [],
  from: "",
  until: "",
  customerId: null,
} satisfies Partial<OrderFilters>;

const STATUS_OPTIONS = ORDER_STATUSES.map((status) => ({
  value: status,
  label: ORDER_STATUS[status].label,
}));

/** Order choices for the cards, which have no headers to click. */
const SORT_OPTIONS = [
  { value: "createdAt desc", label: "Mais recentes" },
  { value: "createdAt asc", label: "Mais antigos" },
  { value: "total desc", label: "Maior total" },
  { value: "total asc", label: "Menor total" },
];

const COLUMNS: readonly Column<OrderSummary>[] = [
  {
    id: "number",
    header: "Número",
    cell: (row) => row.number,
  },
  {
    id: "createdAt",
    header: "Data e hora",
    cell: (row) => formatDateTime(row.createdAt),
    sortValue: (row) => row.createdAt,
  },
  {
    id: "customer",
    header: "Cliente",
    // The mark goes below the name: at its side, or by the number, it would push
    // the situation out of the table.
    cell: (row) => (
      <span className="block max-w-72 min-w-40 whitespace-normal wrap-anywhere">
        {row.customer.name}
        {row.labSession && (
          <span className="mt-1 block">
            <LabBadge />
          </span>
        )}
      </span>
    ),
  },
  {
    id: "itemCount",
    header: "Itens",
    align: "end",
    cell: (row) => row.itemCount,
  },
  {
    id: "total",
    header: "Total",
    align: "end",
    cell: (row) => formatCents(row.totalCents),
    sortValue: (row) => row.totalCents,
  },
  {
    id: "paymentMethod",
    header: "Pagamento",
    cell: (row) => PAYMENT_METHOD[row.paymentMethod].label,
  },
  {
    id: "status",
    header: "Situação",
    cell: (row) => <OrderStatusBadge status={row.status} />,
  },
];

function OrderCard({ order }: { order: OrderSummary }) {
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="flex flex-wrap items-center gap-2 font-semibold text-fg">
          Pedido {order.number}
          {order.labSession && <LabBadge />}
        </span>
        <OrderStatusBadge status={order.status} />
      </div>
      <p className="text-sm text-fg wrap-anywhere">{order.customer.name}</p>
      <p className="flex flex-wrap justify-between gap-x-3 text-sm text-fg-muted">
        <span>
          {formatDateTime(order.createdAt)} ·{" "}
          {formatCount(order.itemCount, "item", "itens")}
        </span>
        <span className="font-semibold text-fg tabular-nums">
          {formatCents(order.totalCents)}
        </span>
      </p>
    </div>
  );
}

/** T04: the orders, with search by number, filters, order and pages of 20. */
export function OrdersPage() {
  const { orders, customers } = useServices();
  const session = useSession();
  const canCreate = can(session.profile, "orders:create");
  // The Estoquista sees the orders, but not the records of the customers.
  const canSeeCustomers = can(session.profile, "customers:view");
  const searchRef = useRef<HTMLInputElement>(null);
  const listState = useListState();
  const { filters, update } = useListAddress(readFilters, writeFilters);
  const { customerId, sortColumn, direction } = filters;
  const searchBox = useSearchBox(filters.search, (search) =>
    update({ search }, { typing: true }),
  );

  const query = {
    search: filters.search.trim() || undefined,
    statuses: filters.statuses.length > 0 ? filters.statuses : undefined,
    customerId: customerId ?? undefined,
    // Both of them, or none, is every order.
    lab:
      filters.origins.length === 1
        ? filters.origins[0] === "laboratorio"
        : undefined,
    createdFrom: filters.from ? startOfDay(filters.from) : undefined,
    createdBefore: filters.until ? startOfNextDay(filters.until) : undefined,
    sortColumn,
    direction,
    page: filters.page,
  };
  const list = useLoad(JSON.stringify(query), (signal) =>
    orders.list(query, { signal }),
  );
  const page = list.data;

  // The name of the customer of the filter, also when there is no order.
  const chosen = useLoad(`customer ${customerId}`, (signal) =>
    customerId && canSeeCustomers
      ? customers.get(customerId, { signal })
      : Promise.resolve(null),
  );
  const customerName =
    chosen.data?.customer.name ??
    page?.items.find((row) => row.customer.id === customerId)?.customer.name ??
    "um cliente";

  const hasFilter =
    filters.search.trim() !== "" ||
    filters.statuses.length > 0 ||
    filters.origins.length > 0 ||
    filters.from !== "" ||
    filters.until !== "" ||
    customerId !== null;

  function clearFilters() {
    searchBox.replace("");
    update(NO_FILTERS);
    // The button that was pressed may disappear; focus goes to the search.
    searchRef.current?.focus();
  }

  function retry() {
    list.reload();
    // The button disappears with the error; focus goes back to the search.
    searchRef.current?.focus();
  }

  function sortBy({ columnId, direction }: SortState) {
    if (isOneOf(columnId, ORDER_SORT_COLUMNS)) {
      update({ sortColumn: columnId, direction });
    }
  }

  function announcement() {
    if (list.status === "loading") return "Carregando pedidos…";
    if (list.status === "error" || !page) return "";
    if (page.total === 0) {
      return hasFilter
        ? "Nenhum resultado para esses filtros."
        : "Nenhum pedido ainda.";
    }
    return formatCount(page.total, "pedido", "pedidos");
  }

  const orderHref = (order: OrderSummary) => orderPath(order.number);

  return (
    <div className="grid gap-6">
      <ScreenHeader
        module="orders"
        action={
          canCreate && (
            <ButtonLink to={NEW_ORDER_PATH} state={listState}>
              <Plus aria-hidden="true" className="size-4" />
              Novo pedido
            </ButtonLink>
          )
        }
      >
        <p className="max-w-2xl text-fg-muted">
          Os pedidos dos clientes, do registro à entrega, com a situação de cada
          um.
        </p>
      </ScreenHeader>

      <Card highlighted className="grid min-w-0 gap-5">
        <div className="grid gap-4">
          <div className="flex flex-wrap items-start gap-3">
            <div className="w-full sm:w-44">
              <TextField
                ref={searchRef}
                label="Buscar pelo número"
                name="busca"
                type="search"
                inputMode="numeric"
                placeholder="1042"
                value={searchBox.text}
                onChange={(event) => searchBox.setText(event.target.value)}
              />
            </div>
            <div className="min-w-36 flex-1 sm:max-w-44">
              <DateField
                label="Criados de"
                name="de"
                max={filters.until || undefined}
                value={filters.from}
                onChange={(from) => update({ from })}
              />
            </div>
            <div className="min-w-36 flex-1 sm:max-w-44">
              <DateField
                label="Até"
                name="ate"
                min={filters.from || undefined}
                value={filters.until}
                onChange={(until) => update({ until })}
              />
            </div>
            {canSeeCustomers && (
              <div className="w-full sm:min-w-56 sm:flex-1 lg:max-w-sm">
                <CustomerPicker
                  label="Cliente"
                  onPick={(customer) => update({ customerId: customer.id })}
                />
              </div>
            )}
            <div className="w-full sm:w-44 xl:hidden">
              <SelectField
                label="Ordenar por"
                name="ordem"
                options={SORT_OPTIONS}
                value={`${sortColumn} ${direction}`}
                onChange={(event) => {
                  const [columnId, way] = event.target.value.split(" ");
                  if (isOneOf(way, DIRECTIONS)) {
                    sortBy({ columnId, direction: way });
                  }
                }}
              />
            </div>
          </div>

          <FilterChips
            legend="Situação"
            options={STATUS_OPTIONS}
            selected={filters.statuses}
            onChange={(statuses) => update({ statuses })}
          />
          <FilterChips
            legend="Origem"
            options={ORIGIN_OPTIONS}
            selected={filters.origins}
            onChange={(origins) => update({ origins })}
          />

          {hasFilter && (
            <div className="flex flex-wrap items-center gap-3">
              {customerId && (
                <span className="inline-flex max-w-full items-center rounded-full border border-accent bg-accent/10 pl-3 text-sm">
                  <span className="min-w-0 wrap-anywhere">
                    Pedidos de {customerName}
                  </span>
                  <IconButton
                    icon={X}
                    label="Tirar o filtro de cliente"
                    tone="quiet"
                    onClick={() => {
                      update({ customerId: null });
                      searchRef.current?.focus();
                    }}
                  />
                </span>
              )}
              <Button variant="ghost" onClick={clearFilters}>
                Limpar filtros
              </Button>
            </div>
          )}
        </div>

        <div aria-busy={list.status === "loading"} className="min-w-0">
          {list.status === "loading" && <ListSkeleton />}

          {list.status === "error" && (
            <StateMessage
              role="alert"
              tone="danger"
              icon={CircleAlert}
              title={errorMessage(list.error)}
              action={
                <Button variant="secondary" onClick={retry}>
                  <RotateCw aria-hidden="true" className="size-4" />
                  Tentar de novo
                </Button>
              }
            >
              Confira a conexão e tente de novo. A busca e os filtros continuam
              como estavam.
            </StateMessage>
          )}

          {page && page.total === 0 && hasFilter && (
            <StateMessage
              icon={SearchX}
              title="Nenhum resultado para esses filtros"
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Limpar filtros
                </Button>
              }
            >
              Mude o número, a situação, a origem, o período ou o cliente.
            </StateMessage>
          )}

          {page && page.total === 0 && !hasFilter && (
            <StateMessage
              icon={ShoppingCart}
              title="Nenhum pedido ainda"
              action={
                canCreate && (
                  <ButtonLink to={NEW_ORDER_PATH}>
                    <Plus aria-hidden="true" className="size-4" />
                    Registrar o primeiro pedido
                  </ButtonLink>
                )
              }
            >
              {canCreate
                ? "Escolha o cliente e os produtos, e acompanhe o pedido daqui."
                : "Os pedidos aparecem aqui quando o atendimento os registrar."}
            </StateMessage>
          )}

          {page && page.total > 0 && (
            <>
              <div className="hidden xl:block">
                <DataTable
                  caption="Pedidos"
                  dense
                  columns={COLUMNS}
                  rows={page.items}
                  getRowKey={(order) => order.id}
                  getRowHref={orderHref}
                  rowState={listState}
                  sort={{ columnId: sortColumn, direction }}
                  onSortChange={sortBy}
                />
              </div>
              <div className="xl:hidden">
                <CardList
                  label="Pedidos"
                  rows={page.items}
                  getRowKey={(order) => order.id}
                  getRowHref={orderHref}
                  rowState={listState}
                  renderCard={(order) => <OrderCard order={order} />}
                />
              </div>
            </>
          )}
        </div>

        {page && page.total > 0 && (
          <Pagination
            page={page.page}
            pageCount={page.pageCount}
            summary={`Mostrando ${page.first}–${page.last} de ${formatCount(page.total, "pedido", "pedidos")}`}
            onPageChange={(next) => update({ page: next })}
          />
        )}

        {/* Always present, so every change of state is read aloud */}
        <p aria-live="polite" className="sr-only">
          {announcement()}
        </p>
      </Card>
    </div>
  );
}
