import { SearchX, Waypoints } from "lucide-react";
import { useRef } from "react";

import { ScreenHeader } from "../../../components/app/ScreenHeader";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { CardList } from "../../../components/ui/CardList";
import { DataTable, type Column } from "../../../components/ui/DataTable";
import { Pagination } from "../../../components/ui/Pagination";
import { SelectField } from "../../../components/ui/SelectField";
import { StateMessage } from "../../../components/ui/StateMessage";
import { TextField } from "../../../components/ui/TextField";
import { TextLink } from "../../../components/ui/TextLink";
import {
  DELIVERY_STATUS,
  DELIVERY_STATUSES,
  EVENT_TYPE,
  EVENT_TYPES,
  PLATFORM_SERVICE,
  type Delivery,
  type DeliveryStatus,
  type EventType,
} from "../../../domain/event";
import { formatCount } from "../../../lib/count";
import { formatExactDateTime } from "../../../lib/dates";
import { isOneOf, readPage } from "../../../lib/searchParams";
import type { EventSummary } from "../../../services/eventService";
import { useServices } from "../../../services/servicesContext";
import { orderPath } from "../orders/orderPaths";
import { ListSkeleton } from "../records/ListSkeleton";
import { useListState } from "../records/listReturn";
import { PanelPart } from "../records/PanelPart";
import { UpToDate } from "../records/UpToDate";
import { useFreshLoad } from "../records/useFreshLoad";
import { useListAddress } from "../records/useListAddress";
import { useSearchBox } from "../records/useSearchBox";
import { DeadMessages } from "./DeadMessages";
import { DeliveryStatusBadge } from "./DeliveryStatusBadge";
import { EVENTS_PAUSE_MS, eventPath } from "./eventPaths";

/** Longer than any order number will be, and short enough for the API. */
const MAX_DIGITS = 12;

type EventFilters = {
  /** The number of an order, in digits; "" for all */
  search: string;
  type: EventType | "";
  status: DeliveryStatus | "";
  page: number;
};

const digitsOf = (text: string) => text.replace(/\D/g, "").slice(0, MAX_DIGITS);

function readFilters(params: URLSearchParams): EventFilters {
  const type = params.get("tipo") ?? "";
  const status = params.get("situacao") ?? "";
  return {
    search: digitsOf(params.get("pedido") ?? ""),
    type: isOneOf(type, EVENT_TYPES) ? type : "",
    status: isOneOf(status, DELIVERY_STATUSES) ? status : "",
    page: readPage(params),
  };
}

// Defaults stay out of the address, to keep links short.
function writeFilters(filters: EventFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search !== "") params.set("pedido", filters.search);
  if (filters.type !== "") params.set("tipo", filters.type);
  if (filters.status !== "") params.set("situacao", filters.status);
  if (filters.page > 1) params.set("pagina", String(filters.page));
  return params;
}

const NO_FILTERS = {
  search: "",
  type: "",
  status: "",
} satisfies Partial<EventFilters>;

const TYPE_OPTIONS = [
  { value: "", label: "Todos" },
  ...EVENT_TYPES.map((type) => ({ value: type, label: EVENT_TYPE[type].name })),
];
const STATUS_OPTIONS = [
  { value: "", label: "Todas" },
  ...DELIVERY_STATUSES.map((status) => ({
    value: status,
    label: DELIVERY_STATUS[status].label,
  })),
];

/** Each service that receives the event, and how it stands there. */
function Deliveries({ deliveries }: { deliveries: readonly Delivery[] }) {
  return (
    <ul className="grid gap-1.5">
      {deliveries.map(({ queue, service, status }) => (
        <li
          key={queue}
          className="flex flex-wrap items-center gap-x-3 gap-y-1 xl:justify-between"
        >
          <span className="font-mono text-xs text-fg-muted">
            {PLATFORM_SERVICE[service].name}
          </span>
          <DeliveryStatusBadge status={status} />
        </li>
      ))}
    </ul>
  );
}

const COLUMNS: readonly Column<EventSummary>[] = [
  {
    id: "type",
    header: "Evento",
    cell: (row) => (
      <span className="font-mono">{EVENT_TYPE[row.type].name}</span>
    ),
  },
  {
    id: "source",
    header: "Origem",
    cell: (row) => (
      <span className="font-mono text-xs">
        {PLATFORM_SERVICE[row.source].name}
      </span>
    ),
  },
  {
    id: "order",
    header: "Pedido",
    cell: (row) =>
      row.orderNumber === null ? (
        "—"
      ) : (
        <TextLink to={orderPath(row.orderNumber)}>
          Pedido {row.orderNumber}
        </TextLink>
      ),
  },
  {
    id: "occurredAt",
    header: "Data e hora",
    cell: (row) => formatExactDateTime(row.occurredAt),
  },
  {
    id: "deliveries",
    header: "Processamento",
    cell: (row) => <Deliveries deliveries={row.deliveries} />,
  },
];

function EventCard({ event }: { event: EventSummary }) {
  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <span className="font-mono font-semibold text-fg wrap-anywhere">
          {EVENT_TYPE[event.type].name}
        </span>
        <span className="text-sm text-fg">
          {event.orderNumber !== null && `Pedido ${event.orderNumber} · `}
          <span className="font-mono text-xs">
            {PLATFORM_SERVICE[event.source].name}
          </span>
        </span>
        <span className="text-sm text-fg-muted">
          {formatExactDateTime(event.occurredAt)}
        </span>
      </div>
      <Deliveries deliveries={event.deliveries} />
    </div>
  );
}

/** T14: what the services tell each other, and what failed (RF27, RF28). */
export function EventsPage() {
  const { events } = useServices();
  const listState = useListState();
  const filtersRef = useRef<HTMLDivElement>(null);
  const { filters, update } = useListAddress(readFilters, writeFilters);
  const searchBox = useSearchBox(filters.search, (search) =>
    update({ search }, { typing: true }),
  );

  const query = {
    orderNumber: filters.search === "" ? undefined : Number(filters.search),
    type: filters.type || undefined,
    status: filters.status || undefined,
    page: filters.page,
  };
  const list = useFreshLoad(
    JSON.stringify(query),
    (signal) => events.list(query, { signal }),
    EVENTS_PAUSE_MS,
  );
  const dead = useFreshLoad(
    "dead",
    (signal) => events.deadMessages({ signal }),
    EVENTS_PAUSE_MS,
  );
  const page = list.value;

  const hasFilter =
    filters.search !== "" || filters.type !== "" || filters.status !== "";

  function clearFilters() {
    searchBox.replace("");
    update(NO_FILTERS);
    // The button that was pressed disappears; focus goes to the filters.
    filtersRef.current?.focus();
  }

  function announcement() {
    if (!page) return list.error === undefined ? "Carregando eventos…" : "";
    if (page.total === 0) {
      return hasFilter
        ? "Nenhum resultado para esses filtros."
        : "Nenhum evento ainda.";
    }
    return formatCount(page.total, "evento", "eventos");
  }

  return (
    <div className="grid gap-6">
      <ScreenHeader
        module="events"
        action={
          <UpToDate
            waiting={page === undefined}
            failing={list.error !== undefined}
          />
        }
      >
        <p className="max-w-2xl text-fg-muted">
          O que cada serviço avisou aos outros, do mais recente ao mais antigo,
          e como cada um tratou o aviso.
        </p>
      </ScreenHeader>

      <DeadMessages
        dead={dead}
        onDecided={() => {
          dead.retry();
          list.retry();
        }}
      />

      <Card highlighted className="grid min-w-0 gap-5">
        <div
          ref={filtersRef}
          tabIndex={-1}
          role="group"
          aria-label="Filtros"
          className="flex flex-wrap items-end gap-3 outline-none"
        >
          <div className="min-w-36 flex-1 sm:max-w-44">
            <TextField
              label="Número do pedido"
              name="pedido"
              type="search"
              inputMode="numeric"
              placeholder="1042"
              value={searchBox.text}
              onChange={(event) =>
                searchBox.setText(digitsOf(event.target.value))
              }
            />
          </div>
          <div className="w-full sm:w-52">
            <SelectField
              label="Evento"
              name="tipo"
              options={TYPE_OPTIONS}
              value={filters.type}
              onChange={({ target: { value } }) =>
                update({ type: isOneOf(value, EVENT_TYPES) ? value : "" })
              }
            />
          </div>
          <div className="w-full sm:w-52">
            <SelectField
              label="Situação"
              name="situacao"
              options={STATUS_OPTIONS}
              value={filters.status}
              onChange={({ target: { value } }) =>
                update({
                  status: isOneOf(value, DELIVERY_STATUSES) ? value : "",
                })
              }
            />
          </div>
          {hasFilter && (
            <Button variant="ghost" onClick={clearFilters}>
              Limpar filtros
            </Button>
          )}
        </div>

        <div aria-busy={page === undefined} className="min-w-0">
          <PanelPart part={list} placeholder={<ListSkeleton />}>
            {({ items, total }) =>
              total === 0 ? (
                hasFilter ? (
                  <StateMessage
                    icon={SearchX}
                    title="Nenhum resultado para esses filtros"
                    action={
                      <Button variant="secondary" onClick={clearFilters}>
                        Limpar filtros
                      </Button>
                    }
                  >
                    Mude o pedido, o evento ou a situação.
                  </StateMessage>
                ) : (
                  <StateMessage icon={Waypoints} title="Nenhum evento ainda">
                    Cada passo de um pedido novo aparece aqui, a partir da
                    criação dele.
                  </StateMessage>
                )
              ) : (
                <>
                  <div className="hidden xl:block">
                    <DataTable
                      caption="Eventos"
                      columns={COLUMNS}
                      rows={items}
                      getRowKey={(event) => event.id}
                      getRowHref={(event) => eventPath(event.id)}
                      rowState={listState}
                      sort={{ columnId: "occurredAt", direction: "desc" }}
                      onSortChange={() => {}}
                    />
                  </div>
                  <div className="xl:hidden">
                    <CardList
                      label="Eventos"
                      rows={items}
                      getRowKey={(event) => event.id}
                      getRowHref={(event) => eventPath(event.id)}
                      rowState={listState}
                      renderCard={(event) => <EventCard event={event} />}
                    />
                  </div>
                </>
              )
            }
          </PanelPart>
        </div>

        {page && page.total > 0 && (
          <Pagination
            page={page.page}
            pageCount={page.pageCount}
            summary={`Mostrando ${page.first}–${page.last} de ${formatCount(page.total, "evento", "eventos")}`}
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
