import { CircleAlert, Plus, RotateCw, SearchX, UsersRound } from "lucide-react";
import { useRef, type ReactNode } from "react";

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
import { Pagination } from "../../../components/ui/Pagination";
import { SelectField } from "../../../components/ui/SelectField";
import { Skeleton } from "../../../components/ui/Skeleton";
import { StateMessage } from "../../../components/ui/StateMessage";
import { TextField } from "../../../components/ui/TextField";
import { CUSTOMER_KIND } from "../../../domain/customer";
import type { CustomerId } from "../../../domain/ids";
import { can } from "../../../domain/permissions";
import { formatCount } from "../../../lib/count";
import { maskDocument } from "../../../lib/documents";
import { maskPhone } from "../../../lib/masks";
import { isOneOf, readChoice, readPage } from "../../../lib/searchParams";
import type { SortDirection } from "../../../lib/sort";
import type { CustomerSummary } from "../../../services/customerService";
import { useServices } from "../../../services/servicesContext";
import { useSession } from "../../../auth/useSession";
import { ListSkeleton } from "../records/ListSkeleton";
import { SituationBadge } from "../records/SituationBadge";
import { errorMessage } from "../records/errorMessage";
import { useListState } from "../records/listReturn";
import { useListAddress } from "../records/useListAddress";
import { useLoad } from "../records/useLoad";
import { useSearchBox } from "../records/useSearchBox";

const SITUATIONS = ["ativo", "inativo"] as const;
type Situation = (typeof SITUATIONS)[number];

const DIRECTIONS = ["asc", "desc"] as const;

type CustomerFilters = {
  search: string;
  situation: Situation | "";
  /** The API of customers sorts by name only (ADR 0012) */
  direction: SortDirection;
  page: number;
};

function readFilters(params: URLSearchParams): CustomerFilters {
  return {
    search: params.get("busca") ?? "",
    situation: readChoice(params, "situacao", [...SITUATIONS, ""], ""),
    direction: readChoice(params, "sentido", DIRECTIONS, "asc"),
    page: readPage(params),
  };
}

// Defaults stay out of the address, to keep links short.
function writeFilters(filters: CustomerFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search.trim() !== "") params.set("busca", filters.search);
  if (filters.situation !== "") params.set("situacao", filters.situation);
  if (filters.direction !== "asc") params.set("sentido", filters.direction);
  if (filters.page > 1) params.set("pagina", String(filters.page));
  return params;
}

const SITUATION_OPTIONS = [
  { value: "", label: "Todas" },
  { value: "ativo", label: "Ativos" },
  { value: "inativo", label: "Inativos" },
];

/** Order choices for phones, where there are no table headers to click. */
const SORT_OPTIONS = [
  { value: "asc", label: "Nome, de A a Z" },
  { value: "desc", label: "Nome, de Z a A" },
];

/** How many orders a customer has, read from the orders apart from the list. */
type OrdersOf = (customer: CustomerSummary) => ReactNode;

/** Two facts of a kind in one column, so all of them fit beside the menu. */
function TwoLines({ first, second }: { first: ReactNode; second: ReactNode }) {
  return (
    <span className="grid gap-0.5">
      <span>{first}</span>
      <span className="text-fg-muted">{second}</span>
    </span>
  );
}

function columnsWith(ordersOf: OrdersOf): readonly Column<CustomerSummary>[] {
  return [
    {
      id: "name",
      header: "Nome",
      cell: (row) => row.name,
      sortValue: (row) => row.name,
    },
    {
      id: "document",
      header: "Documento",
      cell: (row) => (
        <TwoLines
          first={
            <span className="font-mono text-sm">
              {maskDocument(row.document)}
            </span>
          }
          second={CUSTOMER_KIND[row.kind].label}
        />
      ),
    },
    {
      id: "contact",
      header: "Contato",
      cell: (row) => (
        <TwoLines
          first={row.email}
          second={<span className="tabular-nums">{maskPhone(row.phone)}</span>}
        />
      ),
    },
    {
      id: "situation",
      header: "Situação",
      cell: (row) => <SituationBadge active={row.active} />,
    },
    { id: "orders", header: "Pedidos", align: "end", cell: ordersOf },
  ];
}

function CustomerCard({
  customer,
  orders,
}: {
  customer: CustomerSummary;
  orders: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 font-semibold text-fg">{customer.name}</span>
        <SituationBadge active={customer.active} />
      </div>
      <div className="grid gap-0.5 text-sm text-fg-muted">
        <span>
          {CUSTOMER_KIND[customer.kind].label} ·{" "}
          <span className="font-mono whitespace-nowrap">
            {maskDocument(customer.document)}
          </span>
        </span>
        <span className="break-all">{customer.email}</span>
        <span>
          Pedidos: <span className="text-fg tabular-nums">{orders}</span>
        </span>
      </div>
    </div>
  );
}

/** T07: the customers, with search, situation, order and pages of 20. */
export function CustomersPage() {
  const { customers, orders } = useServices();
  const session = useSession();
  const canManage = can(session.profile, "customers:manage");
  const searchRef = useRef<HTMLInputElement>(null);
  const listState = useListState();
  const { filters, update } = useListAddress(readFilters, writeFilters);
  const searchBox = useSearchBox(filters.search, (search) =>
    update({ search }, { typing: true }),
  );

  const query = {
    search: filters.search.trim() || undefined,
    active:
      filters.situation === "" ? undefined : filters.situation === "ativo",
    sortColumn: "name" as const,
    direction: filters.direction,
    page: filters.page,
  };
  const list = useLoad(JSON.stringify(query), (signal) =>
    customers.list(query, { signal }),
  );

  const hasFilter = filters.search.trim() !== "" || filters.situation !== "";
  const page = list.data;

  // The orders are another service: the list does not wait for it, and works
  // without it, with only this column saying so.
  const ids = page?.items.map((customer) => customer.id) ?? [];
  const counts = useLoad(`orders of ${ids.join()}`, async (signal) =>
    ids.length === 0
      ? new Map<CustomerId, number>()
      : orders.countByCustomer(ids, { signal }),
  );

  function ordersOf(customer: CustomerSummary): ReactNode {
    if (counts.status === "loading") {
      return <Skeleton className="ml-auto inline-block h-4 w-8" />;
    }
    if (counts.status === "error") {
      return <span className="text-fg-muted">indisponível agora</span>;
    }
    return counts.data.get(customer.id) ?? "—";
  }

  function clearFilters() {
    searchBox.replace("");
    update({ search: "", situation: "" });
    // The button that was pressed may disappear; focus goes to the search.
    searchRef.current?.focus();
  }

  function retry() {
    list.reload();
    // The button disappears with the error; focus goes back to the search.
    searchRef.current?.focus();
  }

  function handleSortChange(sort: SortState) {
    if (sort.columnId === "name") {
      update({ direction: sort.direction });
    }
  }

  function announcement() {
    if (list.status === "loading") return "Carregando clientes…";
    if (list.status === "error" || !page) return "";
    if (page.total === 0) {
      return hasFilter
        ? "Nenhum resultado para esses filtros."
        : "Nenhum cliente cadastrado ainda.";
    }
    return formatCount(page.total, "cliente", "clientes");
  }

  const customerHref = (customer: CustomerSummary) =>
    `/app/clientes/${customer.id}`;

  return (
    <div className="grid gap-6">
      <ScreenHeader
        module="customers"
        action={
          canManage && (
            <ButtonLink to="/app/clientes/novo" state={listState}>
              <Plus aria-hidden="true" className="size-4" />
              Novo cliente
            </ButtonLink>
          )
        }
      >
        <p className="max-w-2xl text-fg-muted">
          Quem compra da empresa: os clientes ativos podem fazer novos pedidos.
        </p>
      </ScreenHeader>

      <Card highlighted className="grid min-w-0 gap-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1 lg:max-w-sm">
            <TextField
              ref={searchRef}
              label="Buscar cliente"
              name="busca"
              type="search"
              placeholder="Nome, CPF ou CNPJ"
              value={searchBox.text}
              onChange={(event) => searchBox.setText(event.target.value)}
            />
          </div>
          <div className="w-full sm:w-40">
            <SelectField
              label="Situação"
              name="situacao"
              options={SITUATION_OPTIONS}
              value={filters.situation}
              onChange={(event) =>
                update({
                  situation: event.target.value as CustomerFilters["situation"],
                })
              }
            />
          </div>
          <div className="w-full sm:w-48 xl:hidden">
            <SelectField
              label="Ordenar por"
              name="sentido"
              options={SORT_OPTIONS}
              value={filters.direction}
              onChange={(event) => {
                const direction = event.target.value;
                if (isOneOf(direction, DIRECTIONS)) update({ direction });
              }}
            />
          </div>
          {hasFilter && (
            <Button variant="ghost" onClick={clearFilters} className="shrink-0">
              Limpar filtros
            </Button>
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
              Mude a busca ou a situação escolhida. A busca procura no nome e no
              CPF ou CNPJ, com ou sem pontuação.
            </StateMessage>
          )}

          {page && page.total === 0 && !hasFilter && (
            <StateMessage
              icon={UsersRound}
              title="Nenhum cliente cadastrado ainda"
              action={
                canManage && (
                  <ButtonLink to="/app/clientes/novo">
                    <Plus aria-hidden="true" className="size-4" />
                    Cadastrar o primeiro cliente
                  </ButtonLink>
                )
              }
            >
              {canManage
                ? "Cadastre o primeiro cliente para começar a registrar pedidos."
                : "Os clientes aparecem aqui quando o atendimento os cadastrar."}
            </StateMessage>
          )}

          {page && page.total > 0 && (
            <>
              <div className="hidden xl:block">
                <DataTable
                  caption="Clientes"
                  columns={columnsWith(ordersOf)}
                  rows={page.items}
                  getRowKey={(customer) => customer.id}
                  getRowHref={customerHref}
                  rowState={listState}
                  sort={{ columnId: "name", direction: filters.direction }}
                  onSortChange={handleSortChange}
                />
              </div>
              <div className="xl:hidden">
                <CardList
                  label="Clientes"
                  rows={page.items}
                  getRowKey={(customer) => customer.id}
                  getRowHref={customerHref}
                  rowState={listState}
                  renderCard={(customer) => (
                    <CustomerCard
                      customer={customer}
                      orders={ordersOf(customer)}
                    />
                  )}
                />
              </div>
            </>
          )}
        </div>

        {page && page.total > 0 && (
          <Pagination
            page={page.page}
            pageCount={page.pageCount}
            summary={`Mostrando ${page.first}–${page.last} de ${formatCount(page.total, "cliente", "clientes")}`}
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
