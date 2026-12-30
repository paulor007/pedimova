import { CircleAlert, History, RotateCw } from "lucide-react";

import { Button } from "../../../components/ui/Button";
import { ButtonLink } from "../../../components/ui/ButtonLink";
import { Card } from "../../../components/ui/Card";
import { CardList } from "../../../components/ui/CardList";
import { DataTable, type Column } from "../../../components/ui/DataTable";
import { Pagination } from "../../../components/ui/Pagination";
import { SelectField } from "../../../components/ui/SelectField";
import { StateMessage } from "../../../components/ui/StateMessage";
import { TextLink } from "../../../components/ui/TextLink";
import { parseId, type ProductId } from "../../../domain/ids";
import {
  STOCK_ADJUSTMENT_TYPE,
  STOCK_MOVEMENT_KIND,
} from "../../../domain/inventory";
import { formatCount } from "../../../lib/count";
import { formatDateTime } from "../../../lib/dates";
import { readChoice, readPage } from "../../../lib/searchParams";
import type { SortDirection } from "../../../lib/sort";
import type { MovementRow } from "../../../services/inventoryService";
import { useServices } from "../../../services/servicesContext";
import { orderPath } from "../orders/orderPaths";
import { ListSkeleton } from "../records/ListSkeleton";
import { errorMessage } from "../records/errorMessage";
import { useListAddress } from "../records/useListAddress";
import { useLoad } from "../records/useLoad";
import {
  INVENTORY_PATH,
  movementsParams,
  movementsPath,
} from "./inventoryPaths";

const DIRECTIONS = ["desc", "asc"] as const;

/** For the cards, which have no column to press. */
const SORT_OPTIONS = [
  { value: "desc", label: "Mais recentes" },
  { value: "asc", label: "Mais antigas" },
];

type MovementFilters = {
  /** This list has no search */
  search: string;
  productId: ProductId | null;
  direction: SortDirection;
  page: number;
};

function readFilters(params: URLSearchParams): MovementFilters {
  return {
    search: "",
    productId: parseId<"Product">(params.get("produto") ?? ""),
    direction: readChoice(params, "sentido", DIRECTIONS, "desc"),
    page: readPage(params),
  };
}

function writeFilters(filters: MovementFilters): URLSearchParams {
  const params = movementsParams();
  if (filters.productId) params.set("produto", filters.productId);
  if (filters.direction !== "desc") params.set("sentido", filters.direction);
  if (filters.page > 1) params.set("pagina", String(filters.page));
  return params;
}

/** "Ajuste: Entrada" for an adjustment, "Reserva" for what an order does. */
function kindOf(row: MovementRow): string {
  const { label } = STOCK_MOVEMENT_KIND[row.kind];
  return row.adjustment
    ? `${label}: ${STOCK_ADJUSTMENT_TYPE[row.adjustment.type].label}`
    : label;
}

/** Units with the way they went; the minus is the sign, and not a hyphen. */
function signedQuantity(row: MovementRow): string {
  const leaves = row.adjustment
    ? row.adjustment.direction === "OUT"
    : row.kind !== "RELEASE";
  return `${leaves ? "−" : "+"}${row.quantity}`;
}

const COLUMNS: readonly Column<MovementRow>[] = [
  {
    id: "at",
    header: "Data e hora",
    cell: (row) => formatDateTime(row.at),
    sortValue: (row) => row.at,
  },
  {
    id: "product",
    header: "Produto",
    cell: (row) => (
      <span className="block max-w-64 min-w-36 whitespace-normal wrap-anywhere">
        {row.product.name}{" "}
        <span className="block font-mono text-xs font-normal text-fg-muted">
          {row.product.sku}
        </span>
      </span>
    ),
  },
  {
    id: "kind",
    header: "Tipo",
    cell: (row) => (
      <span className="block max-w-80 min-w-40 whitespace-normal wrap-anywhere">
        {kindOf(row)}{" "}
        {row.reason && (
          <span className="block text-xs text-fg-muted">{row.reason}</span>
        )}
      </span>
    ),
  },
  {
    id: "quantity",
    header: "Quantidade",
    align: "end",
    cell: signedQuantity,
  },
  {
    id: "availableAfter",
    header: "Saldo depois",
    align: "end",
    cell: (row) => row.availableAfter,
  },
  {
    id: "origin",
    header: "Origem",
    cell: (row) =>
      row.origin.kind === "ORDER" ? (
        <OrderLink number={row.origin.number} />
      ) : (
        row.origin.name
      ),
  },
];

/** To the order that reserved the units, gave them back or took them (T11). */
function OrderLink({
  number,
  className,
}: {
  number: number;
  className?: string;
}) {
  return (
    <TextLink to={orderPath(number)} className={className}>
      Pedido {number}
    </TextLink>
  );
}

function MovementCard({ row }: { row: MovementRow }) {
  return (
    <div className="grid gap-2">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 font-semibold text-fg wrap-anywhere">
          {row.product.name}
        </span>
        <span className="shrink-0 font-semibold text-fg tabular-nums">
          {signedQuantity(row)}
        </span>
      </div>
      <p className="text-sm text-fg wrap-anywhere">
        {kindOf(row)}
        {row.reason && (
          <span className="block text-fg-muted">{row.reason}</span>
        )}
      </p>
      <p className="text-sm text-fg-muted wrap-anywhere">
        {formatDateTime(row.at)}
        {row.origin.kind === "USER" && ` · ${row.origin.name}`} · saldo depois:{" "}
        {row.availableAfter}
      </p>
    </div>
  );
}

/** The movements tab of T11 (RF10): what changed the stock, newest first. */
export function MovementsTab() {
  const { inventory } = useServices();
  const { filters, update } = useListAddress(readFilters, writeFilters);
  const { productId, direction } = filters;

  const query = {
    productId: productId ?? undefined,
    direction,
    page: filters.page,
  };
  const list = useLoad(JSON.stringify(query), (signal) =>
    inventory.movements(query, { signal }),
  );
  // For the name above the list, also when the product has no movement yet.
  const product = useLoad(`product ${productId}`, (signal) =>
    productId
      ? inventory.balance(productId, { signal })
      : Promise.resolve(null),
  );
  const page = list.data;

  function announcement() {
    if (list.status === "loading") return "Carregando as movimentações…";
    if (list.status === "error" || !page) return "";
    return page.total === 0
      ? "Nenhuma movimentação ainda."
      : formatCount(page.total, "movimentação", "movimentações");
  }

  const productHref = (row: MovementRow) => `/app/produtos/${row.product.id}`;

  return (
    <Card highlighted className="grid min-w-0 gap-5">
      {productId && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="min-w-0 text-lg font-semibold wrap-anywhere">
            {product.data
              ? `${product.data.name} (${product.data.sku})`
              : "Um produto"}
          </h2>
          <ButtonLink variant="ghost" to={movementsPath()}>
            Ver as de todos os produtos
          </ButtonLink>
        </div>
      )}

      <div className="w-full sm:w-44 xl:hidden">
        <SelectField
          label="Ordenar por"
          name="ordem"
          options={SORT_OPTIONS}
          value={direction}
          onChange={(event) =>
            update({
              direction: event.target.value as SortDirection,
            })
          }
        />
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
              <Button variant="secondary" onClick={list.reload}>
                <RotateCw aria-hidden="true" className="size-4" />
                Tentar de novo
              </Button>
            }
          >
            Confira a conexão e tente de novo.
          </StateMessage>
        )}

        {page && page.total === 0 && (
          <StateMessage
            icon={History}
            title="Nenhuma movimentação ainda"
            action={
              <ButtonLink variant="secondary" to={INVENTORY_PATH}>
                Ver os saldos
              </ButtonLink>
            }
          >
            Cada ajuste aparece aqui, com quem o fez e o motivo, e também o que
            os pedidos reservam e devolvem.
          </StateMessage>
        )}

        {page && page.total > 0 && (
          <>
            <div className="hidden xl:block">
              <DataTable
                caption="Movimentações"
                columns={COLUMNS}
                rows={page.items}
                getRowKey={(row) => row.id}
                getRowHref={productHref}
                linkColumnId="product"
                dense
                sort={{ columnId: "at", direction }}
                onSortChange={(sort) => update({ direction: sort.direction })}
              />
            </div>
            <div className="xl:hidden">
              <CardList
                label="Movimentações"
                rows={page.items}
                getRowKey={(row) => row.id}
                getRowHref={productHref}
                renderCard={(row) => <MovementCard row={row} />}
                renderActions={(row) =>
                  row.origin.kind === "ORDER" && (
                    <OrderLink
                      number={row.origin.number}
                      className="-my-2 inline-flex min-h-11 items-center text-sm"
                    />
                  )
                }
              />
            </div>
          </>
        )}
      </div>

      {page && page.total > 0 && (
        <Pagination
          page={page.page}
          pageCount={page.pageCount}
          summary={`Mostrando ${page.first}–${page.last} de ${formatCount(page.total, "movimentação", "movimentações")}`}
          onPageChange={(next) => update({ page: next })}
        />
      )}

      {/* Always present, so every change of state is read aloud */}
      <p aria-live="polite" className="sr-only">
        {announcement()}
      </p>
    </Card>
  );
}
