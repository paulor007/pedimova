import { CircleAlert, CreditCard, RotateCw, SearchX } from "lucide-react";
import { useRef } from "react";

import { LabBadge } from "../../../components/app/LabBadge";
import { ScreenHeader } from "../../../components/app/ScreenHeader";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { CardList } from "../../../components/ui/CardList";
import {
  DataTable,
  type Column,
  type SortState,
} from "../../../components/ui/DataTable";
import { DateField } from "../../../components/ui/DateField";
import { FilterChips } from "../../../components/ui/FilterChips";
import { Pagination } from "../../../components/ui/Pagination";
import { SelectField } from "../../../components/ui/SelectField";
import { StateMessage } from "../../../components/ui/StateMessage";
import { TextLink } from "../../../components/ui/TextLink";
import { PAYMENT_METHOD, type PaymentMethod } from "../../../domain/payment";
import {
  PAYMENT_STATUS,
  type PaymentStatus,
} from "../../../domain/paymentStatus";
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
  PAYMENT_SORT_COLUMNS,
  type PaymentSortColumn,
  type PaymentSummary,
} from "../../../services/paymentService";
import { useServices } from "../../../services/servicesContext";
import { orderPath } from "../orders/orderPaths";
import { ListSkeleton } from "../records/ListSkeleton";
import { errorMessage } from "../records/errorMessage";
import { useListState } from "../records/listReturn";
import { useListAddress } from "../records/useListAddress";
import { useLoad } from "../records/useLoad";
import { PaymentStatusBadge } from "./PaymentStatusBadge";
import { paymentPath } from "./paymentPaths";

const DIRECTIONS = ["desc", "asc"] as const;
const STATUSES = Object.keys(PAYMENT_STATUS) as PaymentStatus[];
const METHODS = Object.keys(PAYMENT_METHOD) as PaymentMethod[];

type PaymentFilters = {
  /** This list has no search */
  search: string;
  statuses: readonly PaymentStatus[];
  methods: readonly PaymentMethod[];
  /** Days, both of them included; "" for no limit */
  from: string;
  until: string;
  sortColumn: PaymentSortColumn;
  direction: SortDirection;
  page: number;
};

function readDay(params: URLSearchParams, key: string): string {
  const day = params.get(key) ?? "";
  return isCalendarDay(day) ? day : "";
}

function readFilters(params: URLSearchParams): PaymentFilters {
  return {
    search: "",
    statuses: readChoices(params, "situacao", STATUSES),
    methods: readChoices(params, "forma", METHODS),
    from: readDay(params, "de"),
    until: readDay(params, "ate"),
    sortColumn: readChoice(params, "ordem", PAYMENT_SORT_COLUMNS, "createdAt"),
    direction: readChoice(params, "sentido", DIRECTIONS, "desc"),
    page: readPage(params),
  };
}

// Defaults stay out of the address, to keep links short.
function writeFilters(filters: PaymentFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const status of filters.statuses) params.append("situacao", status);
  for (const method of filters.methods) params.append("forma", method);
  if (filters.from !== "") params.set("de", filters.from);
  if (filters.until !== "") params.set("ate", filters.until);
  if (filters.sortColumn !== "createdAt") {
    params.set("ordem", filters.sortColumn);
  }
  if (filters.direction !== "desc") params.set("sentido", filters.direction);
  if (filters.page > 1) params.set("pagina", String(filters.page));
  return params;
}

const NO_FILTERS = {
  statuses: [],
  methods: [],
  from: "",
  until: "",
} satisfies Partial<PaymentFilters>;

const STATUS_OPTIONS = STATUSES.map((status) => ({
  value: status,
  label: PAYMENT_STATUS[status].label,
}));
const METHOD_OPTIONS = METHODS.map((method) => ({
  value: method,
  label: PAYMENT_METHOD[method].label,
}));

/** Order choices for the cards, which have no headers to click. */
const SORT_OPTIONS = [
  { value: "createdAt desc", label: "Mais recentes" },
  { value: "createdAt asc", label: "Mais antigos" },
  { value: "amount desc", label: "Maior valor" },
  { value: "amount asc", label: "Menor valor" },
];

const COLUMNS: readonly Column<PaymentSummary>[] = [
  {
    id: "id",
    header: "Pagamento",
    cell: (row) => <span className="font-mono">{row.shortId}</span>,
  },
  {
    id: "order",
    header: "Pedido",
    cell: (row) => (
      <>
        <TextLink to={orderPath(row.orderNumber)}>
          Pedido {row.orderNumber}
        </TextLink>
        {row.labSession && (
          <span className="mt-1 block">
            <LabBadge />
          </span>
        )}
      </>
    ),
  },
  {
    id: "method",
    header: "Forma",
    cell: (row) => PAYMENT_METHOD[row.method].label,
  },
  {
    id: "amount",
    header: "Valor",
    align: "end",
    cell: (row) => formatCents(row.amountCents),
    sortValue: (row) => row.amountCents,
  },
  {
    id: "status",
    header: "Situação",
    cell: (row) => <PaymentStatusBadge status={row.status} />,
  },
  {
    id: "createdAt",
    header: "Criado em",
    cell: (row) => formatDateTime(row.createdAt),
    sortValue: (row) => row.createdAt,
  },
  {
    id: "updatedAt",
    header: "Atualizado em",
    cell: (row) => formatDateTime(row.updatedAt),
  },
];

function PaymentCard({ payment }: { payment: PaymentSummary }) {
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="flex flex-wrap items-center gap-2 font-semibold text-fg">
          Pedido {payment.orderNumber}
          {payment.labSession && <LabBadge />}
        </span>
        <PaymentStatusBadge status={payment.status} />
      </div>
      <p className="flex flex-wrap justify-between gap-x-3 text-sm text-fg">
        <span>
          {PAYMENT_METHOD[payment.method].label} ·{" "}
          <span className="font-mono text-xs">{payment.shortId}</span>
        </span>
        <span className="font-semibold tabular-nums">
          {formatCents(payment.amountCents)}
        </span>
      </p>
      <p className="text-sm text-fg-muted">
        {formatDateTime(payment.createdAt)}
      </p>
    </div>
  );
}

/** T12: the payments, with filters, order and pages of 20 (RF23). */
export function PaymentsPage() {
  const { payments } = useServices();
  const listState = useListState();
  const filtersRef = useRef<HTMLDivElement>(null);
  const { filters, update } = useListAddress(readFilters, writeFilters);
  const { sortColumn, direction } = filters;

  const query = {
    statuses: filters.statuses.length > 0 ? filters.statuses : undefined,
    methods: filters.methods.length > 0 ? filters.methods : undefined,
    createdFrom: filters.from ? startOfDay(filters.from) : undefined,
    createdBefore: filters.until ? startOfNextDay(filters.until) : undefined,
    sortColumn,
    direction,
    page: filters.page,
  };
  const list = useLoad(JSON.stringify(query), (signal) =>
    payments.list(query, { signal }),
  );
  const page = list.data;

  const hasFilter =
    filters.statuses.length > 0 ||
    filters.methods.length > 0 ||
    filters.from !== "" ||
    filters.until !== "";

  function clearFilters() {
    update(NO_FILTERS);
    // The button that was pressed disappears; focus goes to the filters.
    filtersRef.current?.focus();
  }

  function retry() {
    list.reload();
    // The button disappears with the error; focus goes back to the filters.
    filtersRef.current?.focus();
  }

  function sortBy({ columnId, direction }: SortState) {
    if (isOneOf(columnId, PAYMENT_SORT_COLUMNS)) {
      update({ sortColumn: columnId, direction });
    }
  }

  function announcement() {
    if (list.status === "loading") return "Carregando pagamentos…";
    if (list.status === "error" || !page) return "";
    if (page.total === 0) {
      return hasFilter
        ? "Nenhum resultado para esses filtros."
        : "Nenhum pagamento ainda.";
    }
    return formatCount(page.total, "pagamento", "pagamentos");
  }

  const paymentHref = (payment: PaymentSummary) => paymentPath(payment.id);

  return (
    <div className="grid gap-6">
      <ScreenHeader module="payments">
        <p className="max-w-2xl text-fg-muted">
          A cobrança de cada pedido, por PIX ou cartão, com a situação dela. O
          estorno nasce do cancelamento do pedido.
        </p>
      </ScreenHeader>

      <Card highlighted className="grid min-w-0 gap-5">
        <div
          ref={filtersRef}
          tabIndex={-1}
          role="group"
          aria-label="Filtros"
          className="grid gap-4 outline-none"
        >
          <div className="flex flex-wrap items-start gap-3">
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
            legend="Forma"
            options={METHOD_OPTIONS}
            selected={filters.methods}
            onChange={(methods) => update({ methods })}
          />
          <FilterChips
            legend="Situação"
            options={STATUS_OPTIONS}
            selected={filters.statuses}
            onChange={(statuses) => update({ statuses })}
          />

          {hasFilter && (
            <div>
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
              Confira a conexão e tente de novo. Os filtros continuam como
              estavam.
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
              Mude a forma, a situação ou o período.
            </StateMessage>
          )}

          {page && page.total === 0 && !hasFilter && (
            <StateMessage icon={CreditCard} title="Nenhum pagamento ainda">
              A cobrança de um pedido aparece aqui assim que o estoque separa os
              itens dele.
            </StateMessage>
          )}

          {page && page.total > 0 && (
            <>
              <div className="hidden xl:block">
                <DataTable
                  caption="Pagamentos"
                  dense
                  columns={COLUMNS}
                  rows={page.items}
                  getRowKey={(payment) => payment.id}
                  getRowHref={paymentHref}
                  rowState={listState}
                  sort={{ columnId: sortColumn, direction }}
                  onSortChange={sortBy}
                />
              </div>
              <div className="xl:hidden">
                <CardList
                  label="Pagamentos"
                  rows={page.items}
                  getRowKey={(payment) => payment.id}
                  getRowHref={paymentHref}
                  rowState={listState}
                  renderCard={(payment) => <PaymentCard payment={payment} />}
                />
              </div>
            </>
          )}
        </div>

        {page && page.total > 0 && (
          <Pagination
            page={page.page}
            pageCount={page.pageCount}
            summary={`Mostrando ${page.first}–${page.last} de ${formatCount(page.total, "pagamento", "pagamentos")}`}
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
