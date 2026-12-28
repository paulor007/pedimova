import {
  CircleAlert,
  History,
  PackageOpen,
  RotateCw,
  SearchX,
  SlidersHorizontal,
} from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Link } from "react-router";

import { useSession } from "../../../auth/useSession";
import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { ButtonLink } from "../../../components/ui/ButtonLink";
import { Card } from "../../../components/ui/Card";
import { CardList } from "../../../components/ui/CardList";
import {
  DataTable,
  type Column,
  type SortState,
} from "../../../components/ui/DataTable";
import { FilterChips } from "../../../components/ui/FilterChips";
import { Pagination } from "../../../components/ui/Pagination";
import { SelectField } from "../../../components/ui/SelectField";
import { StateMessage } from "../../../components/ui/StateMessage";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { TextField } from "../../../components/ui/TextField";
import { parseId, type ProductId } from "../../../domain/ids";
import { STOCK_ALERT, type StockAlert } from "../../../domain/inventory";
import { can } from "../../../domain/permissions";
import { formatCount } from "../../../lib/count";
import { isOneOf, readChoice, readPage } from "../../../lib/searchParams";
import type { SortDirection } from "../../../lib/sort";
import {
  BALANCE_SORT_COLUMNS,
  type BalanceSortColumn,
  type StockRow,
} from "../../../services/inventoryService";
import { useServices } from "../../../services/servicesContext";
import { ListSkeleton } from "../records/ListSkeleton";
import { errorMessage } from "../records/errorMessage";
import { useListAddress } from "../records/useListAddress";
import { useLoad } from "../records/useLoad";
import { useSearchBox } from "../records/useSearchBox";
import { AdjustmentDialog } from "./AdjustmentDialog";
import { movementsPath } from "./inventoryPaths";

const DIRECTIONS = ["asc", "desc"] as const;

type BalanceFilters = {
  search: string;
  belowMinimum: boolean;
  sortColumn: BalanceSortColumn;
  direction: SortDirection;
  page: number;
  /** The product whose stock is being adjusted, in a window */
  adjusting: ProductId | null;
};

const DEFAULT_SORT: BalanceSortColumn = "sku";
const DEFAULT_DIRECTION: SortDirection = "asc";

function readFilters(params: URLSearchParams): BalanceFilters {
  return {
    search: params.get("busca") ?? "",
    belowMinimum: params.get("abaixo") === "sim",
    sortColumn: readChoice(params, "ordem", BALANCE_SORT_COLUMNS, DEFAULT_SORT),
    direction: readChoice(params, "sentido", DIRECTIONS, DEFAULT_DIRECTION),
    page: readPage(params),
    adjusting: parseId<"Product">(params.get("ajustar") ?? ""),
  };
}

// Defaults stay out of the address, to keep links short.
function writeFilters(filters: BalanceFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search.trim() !== "") params.set("busca", filters.search);
  if (filters.belowMinimum) params.set("abaixo", "sim");
  if (
    filters.sortColumn !== DEFAULT_SORT ||
    filters.direction !== DEFAULT_DIRECTION
  ) {
    params.set("ordem", filters.sortColumn);
    params.set("sentido", filters.direction);
  }
  if (filters.page > 1) params.set("pagina", String(filters.page));
  if (filters.adjusting) params.set("ajustar", filters.adjusting);
  return params;
}

/** Order choices for phones, where there are no table headers to click. */
const SORT_OPTIONS = [
  { value: "sku-asc", label: "SKU, de A a Z" },
  { value: "sku-desc", label: "SKU, de Z a A" },
  { value: "available-asc", label: "Menos disponíveis primeiro" },
  { value: "available-desc", label: "Mais disponíveis primeiro" },
];

function AlertBadge({ alert }: { alert: StockAlert }) {
  const { label, tone } = STOCK_ALERT[alert];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}

function BalanceCard({ row }: { row: StockRow }) {
  const numbers: [string, number][] = [
    ["Físico", row.physical],
    ["Reservado", row.reserved],
    ["Disponível", row.available],
    ["Mínimo", row.minimum],
  ];
  return (
    <div className="grid gap-3">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 font-semibold text-fg wrap-anywhere">
          {row.name}
          {!row.active && <Inactive />}
        </span>
        <AlertBadge alert={row.alert} />
      </div>
      <span className="font-mono text-sm text-fg-muted wrap-anywhere">
        {row.sku}
      </span>
      <dl className="grid grid-cols-4 gap-2 text-sm">
        {numbers.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="truncate text-xs text-fg-muted">{label}</dt>
            <dd className="text-fg tabular-nums wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Inactive() {
  return <span className="font-normal text-fg-muted"> (inativo)</span>;
}

/** The balances tab of T11 (RF08), with the window that adjusts them (RF09). */
export function BalancesTab() {
  const { inventory } = useServices();
  const session = useSession();
  const canAdjust = can(session.profile, "inventory:adjust");
  const searchRef = useRef<HTMLInputElement>(null);
  const { filters, update } = useListAddress(readFilters, writeFilters);
  const searchBox = useSearchBox(filters.search, (search) =>
    update({ search }, { typing: true }),
  );

  const query = {
    search: filters.search.trim() || undefined,
    belowMinimum: filters.belowMinimum || undefined,
    sortColumn: filters.sortColumn,
    direction: filters.direction,
    page: filters.page,
  };
  const list = useLoad(JSON.stringify(query), (signal) =>
    inventory.balances(query, { signal }),
  );
  // After an adjustment the rows stay while they are read again, so the
  // focus goes back to the button that opened the window.
  const page = list.data ?? (list.status === "loading" ? list.kept : undefined);

  // The window opens over the balance of this moment, and not over the one
  // of the list, which may be older.
  const adjusting = canAdjust ? filters.adjusting : null;
  const chosen = useLoad(`adjust ${adjusting}`, (signal) =>
    adjusting
      ? inventory.balance(adjusting, { signal })
      : Promise.resolve(null),
  );
  const chosenRow = adjusting ? (chosen.data ?? chosen.kept) : undefined;
  const notFound = adjusting !== null && chosen.data === null;
  const notRead = adjusting !== null && chosen.status === "error" && !chosenRow;

  const hasFilter = filters.search.trim() !== "" || filters.belowMinimum;

  // Opening and closing the window leaves no entry in the history.
  function setAdjusting(id: ProductId | null) {
    update({ adjusting: id, page: filters.page }, { replace: true });
  }

  function clearFilters() {
    searchBox.replace("");
    update({ search: "", belowMinimum: false });
    // The button that was pressed may disappear; focus goes to the search.
    searchRef.current?.focus();
  }

  function retry() {
    list.reload();
    searchRef.current?.focus();
  }

  function handleSortChange(sort: SortState) {
    if (isOneOf(sort.columnId, BALANCE_SORT_COLUMNS)) {
      update({ sortColumn: sort.columnId, direction: sort.direction });
    }
  }

  function handleSortOption(value: string) {
    const [column, direction] = value.split("-");
    if (
      isOneOf(column, BALANCE_SORT_COLUMNS) &&
      isOneOf(direction, DIRECTIONS)
    ) {
      update({ sortColumn: column, direction });
    }
  }

  function announcement() {
    if (list.status === "loading") return "Carregando o estoque…";
    if (list.status === "error" || !page) return "";
    if (page.total === 0) {
      return hasFilter
        ? "Nenhum resultado para esses filtros."
        : "Nenhum produto no estoque ainda.";
    }
    return formatCount(page.total, "produto", "produtos");
  }

  const productHref = (row: StockRow) => `/app/produtos/${row.productId}`;

  const adjustButton = (row: StockRow, icon?: ReactNode) =>
    canAdjust && (
      <Button
        variant="secondary"
        aria-label={`Ajustar estoque de ${row.sku}`}
        onClick={() => setAdjusting(row.productId)}
      >
        {icon}
        Ajustar
      </Button>
    );

  const cardActions = (row: StockRow) => (
    <>
      {adjustButton(
        row,
        <SlidersHorizontal aria-hidden="true" className="size-4" />,
      )}
      <ButtonLink
        variant="ghost"
        to={movementsPath(row.productId)}
        aria-label={`Histórico de ${row.sku}`}
      >
        <History aria-hidden="true" className="size-4" />
        Histórico
      </ButtonLink>
    </>
  );

  // Eight columns: the history is only its icon here, so the actions stay in
  // sight without scrolling the table sideways.
  const rowActions = (row: StockRow) => (
    <div className="flex gap-1">
      {adjustButton(row)}
      <Link
        to={movementsPath(row.productId)}
        aria-label={`Histórico de ${row.sku}`}
        title="Histórico"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-control text-fg-muted transition-colors hover:bg-surface-raised hover:text-fg"
      >
        <History aria-hidden="true" className="size-4" />
      </Link>
    </div>
  );

  const columns: readonly Column<StockRow>[] = [
    {
      id: "product",
      header: "Produto",
      cell: (row) => (
        <span className="block max-w-72 min-w-32 whitespace-normal wrap-anywhere">
          {row.name}
          {!row.active && <Inactive />}
        </span>
      ),
    },
    {
      id: "sku",
      header: "SKU",
      cell: (row) => <span className="font-mono text-sm">{row.sku}</span>,
      sortValue: (row) => row.sku,
    },
    {
      id: "physical",
      header: "Físico",
      align: "end",
      cell: (row) => row.physical,
    },
    {
      id: "reserved",
      header: "Reservado",
      align: "end",
      cell: (row) => row.reserved,
    },
    {
      id: "available",
      header: "Disponível",
      align: "end",
      cell: (row) => <strong className="font-semibold">{row.available}</strong>,
      sortValue: (row) => row.available,
    },
    {
      id: "minimum",
      header: "Mínimo",
      align: "end",
      cell: (row) => row.minimum,
    },
    {
      id: "alert",
      header: "Alerta",
      cell: (row) => <AlertBadge alert={row.alert} />,
    },
    {
      id: "actions",
      header: "Ações",
      cell: rowActions,
    },
  ];

  return (
    <>
      {(notFound || notRead) && (
        <Alert tone="danger" role="alert">
          <p>
            {notFound
              ? "O estoque ainda não conhece este produto. Se ele acabou de ser cadastrado, tente de novo em instantes."
              : errorMessage(chosen.error)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={chosen.reload}>
              <RotateCw aria-hidden="true" className="size-4" />
              Tentar de novo
            </Button>
            <Button variant="ghost" onClick={() => setAdjusting(null)}>
              Fechar aviso
            </Button>
          </div>
        </Alert>
      )}

      <Card highlighted className="grid min-w-0 gap-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1 lg:max-w-sm">
            <TextField
              ref={searchRef}
              label="Buscar produto"
              name="busca"
              type="search"
              placeholder="Nome ou SKU"
              value={searchBox.text}
              onChange={(event) => searchBox.setText(event.target.value)}
            />
          </div>
          <FilterChips
            legend="Mostrar só"
            options={[{ value: "abaixo", label: "Abaixo do mínimo" }]}
            selected={filters.belowMinimum ? ["abaixo"] : []}
            onChange={(selected) =>
              update({ belowMinimum: selected.length > 0 })
            }
          />
          <div className="w-full sm:w-60 xl:hidden">
            <SelectField
              label="Ordenar por"
              name="ordem"
              options={SORT_OPTIONS}
              value={`${filters.sortColumn}-${filters.direction}`}
              onChange={(event) => handleSortOption(event.target.value)}
            />
          </div>
          {hasFilter && (
            <Button variant="ghost" onClick={clearFilters} className="shrink-0">
              Limpar filtros
            </Button>
          )}
        </div>

        <div aria-busy={list.status === "loading"} className="min-w-0">
          {list.status === "loading" && !page && <ListSkeleton />}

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
              Mude a busca ou mostre também os produtos acima do mínimo.
            </StateMessage>
          )}

          {page && page.total === 0 && !hasFilter && (
            <StateMessage
              icon={PackageOpen}
              title="Nenhum produto no estoque ainda"
            >
              Cada produto cadastrado aparece aqui sozinho, com saldo zero.
            </StateMessage>
          )}

          {page && page.total > 0 && (
            <>
              <div className="hidden xl:block">
                <DataTable
                  caption="Saldos"
                  dense
                  columns={columns}
                  rows={page.items}
                  getRowKey={(row) => row.productId}
                  getRowHref={productHref}
                  sort={{
                    columnId: filters.sortColumn,
                    direction: filters.direction,
                  }}
                  onSortChange={handleSortChange}
                />
              </div>
              <div className="xl:hidden">
                <CardList
                  label="Saldos"
                  rows={page.items}
                  getRowKey={(row) => row.productId}
                  getRowHref={productHref}
                  renderCard={(row) => <BalanceCard row={row} />}
                  renderActions={cardActions}
                />
              </div>
            </>
          )}
        </div>

        {page && page.total > 0 && (
          <Pagination
            page={page.page}
            pageCount={page.pageCount}
            summary={`Mostrando ${page.first}–${page.last} de ${formatCount(page.total, "produto", "produtos")}`}
            onPageChange={(next) => update({ page: next })}
          />
        )}

        {/* Always present, so every change of state is read aloud */}
        <p aria-live="polite" className="sr-only">
          {announcement()}
        </p>
      </Card>

      {canAdjust && (
        <AdjustmentDialog
          product={chosenRow ?? undefined}
          onClose={(mayHaveChanged) => {
            setAdjusting(null);
            if (mayHaveChanged) list.reload();
          }}
          onOutdated={chosen.reload}
        />
      )}
    </>
  );
}
