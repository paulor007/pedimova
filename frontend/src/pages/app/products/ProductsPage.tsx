import {
  CircleAlert,
  PackageOpen,
  Plus,
  RotateCw,
  SearchX,
} from "lucide-react";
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
import { can } from "../../../domain/permissions";
import {
  PRODUCT_CATEGORIES,
  PRODUCT_CATEGORY,
  type ProductCategory,
} from "../../../domain/product";
import { formatCount } from "../../../lib/count";
import { formatCents } from "../../../lib/money";
import { isOneOf, readChoice, readPage } from "../../../lib/searchParams";
import type { SortDirection } from "../../../lib/sort";
import {
  PRODUCT_SORT_COLUMNS,
  type ProductSortColumn,
  type ProductSummary,
} from "../../../services/productService";
import { useServices } from "../../../services/servicesContext";
import { useSession } from "../../../auth/useSession";
import { ListSkeleton } from "../records/ListSkeleton";
import { SituationBadge } from "../records/SituationBadge";
import { errorMessage } from "../records/errorMessage";
import { useSearchBox } from "../records/useSearchBox";
import { useListState } from "../records/listReturn";
import { useListAddress } from "../records/useListAddress";
import { useLoad } from "../records/useLoad";

const SITUATIONS = ["ativo", "inativo"] as const;
type Situation = (typeof SITUATIONS)[number];

const DIRECTIONS = ["asc", "desc"] as const;

type ProductFilters = {
  search: string;
  category: ProductCategory | "";
  situation: Situation | "";
  sortColumn: ProductSortColumn;
  direction: SortDirection;
  page: number;
};

/** By SKU, A to Z: the order of the API when the list asks none. */
const DEFAULT_SORT: ProductSortColumn = "sku";
const DEFAULT_DIRECTION: SortDirection = "asc";

function readFilters(params: URLSearchParams): ProductFilters {
  const category = params.get("categoria");
  return {
    search: params.get("busca") ?? "",
    category: isOneOf(category ?? "", PRODUCT_CATEGORIES)
      ? (category as ProductCategory)
      : "",
    situation: readChoice(params, "situacao", [...SITUATIONS, ""], ""),
    sortColumn: readChoice(params, "ordem", PRODUCT_SORT_COLUMNS, DEFAULT_SORT),
    direction: readChoice(params, "sentido", DIRECTIONS, DEFAULT_DIRECTION),
    page: readPage(params),
  };
}

// Defaults stay out of the address, to keep links short.
function writeFilters(filters: ProductFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search.trim() !== "") params.set("busca", filters.search);
  if (filters.category !== "") params.set("categoria", filters.category);
  if (filters.situation !== "") params.set("situacao", filters.situation);
  if (
    filters.sortColumn !== DEFAULT_SORT ||
    filters.direction !== DEFAULT_DIRECTION
  ) {
    params.set("ordem", filters.sortColumn);
    params.set("sentido", filters.direction);
  }
  if (filters.page > 1) params.set("pagina", String(filters.page));
  return params;
}

const CATEGORY_OPTIONS = [
  { value: "", label: "Todas" },
  ...PRODUCT_CATEGORIES.map((category) => ({
    value: category,
    label: PRODUCT_CATEGORY[category].label,
  })),
];

const SITUATION_OPTIONS = [
  { value: "", label: "Todas" },
  { value: "ativo", label: "Ativos" },
  { value: "inativo", label: "Inativos" },
];

/** Order choices for phones, where there are no table headers to click. */
const SORT_OPTIONS = [
  { value: "sku-asc", label: "SKU, de A a Z" },
  { value: "sku-desc", label: "SKU, de Z a A" },
  { value: "name-asc", label: "Nome, de A a Z" },
  { value: "name-desc", label: "Nome, de Z a A" },
  { value: "price-asc", label: "Menor preço primeiro" },
  { value: "price-desc", label: "Maior preço primeiro" },
];

/** What is available of a product, read from the stock apart from the list. */
type AvailableOf = (product: ProductSummary) => ReactNode;

function columnsWith(
  available: AvailableOf,
): readonly Column<ProductSummary>[] {
  return [
    {
      id: "sku",
      header: "SKU",
      cell: (row) => <span className="font-mono text-sm">{row.sku}</span>,
      sortValue: (row) => row.sku,
    },
    {
      id: "name",
      header: "Nome",
      cell: (row) => row.name,
      sortValue: (row) => row.name,
    },
    {
      id: "category",
      header: "Categoria",
      cell: (row) => PRODUCT_CATEGORY[row.category].label,
    },
    {
      id: "price",
      header: "Preço",
      align: "end",
      cell: (row) => formatCents(row.priceCents),
      sortValue: (row) => row.priceCents,
    },
    {
      id: "available",
      header: "Disponível",
      align: "end",
      cell: available,
    },
    {
      id: "situation",
      header: "Situação",
      cell: (row) => <SituationBadge active={row.active} />,
    },
  ];
}

function ProductCard({
  product,
  available,
}: {
  product: ProductSummary;
  available: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 font-semibold text-fg">{product.name}</span>
        <SituationBadge active={product.active} />
      </div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 text-fg-muted">
          <span className="font-mono">{product.sku}</span> ·{" "}
          {PRODUCT_CATEGORY[product.category].label}
        </span>
        <span className="shrink-0 text-fg tabular-nums">
          {formatCents(product.priceCents)}
        </span>
      </div>
      <div className="flex items-center gap-2 text-sm text-fg-muted">
        Disponível: <span className="text-fg tabular-nums">{available}</span>
      </div>
    </div>
  );
}

/** T09: the products, with search, filters, order and pages of 20. */
export function ProductsPage() {
  const { products, inventory } = useServices();
  const session = useSession();
  const canManage = can(session.profile, "products:manage");
  const searchRef = useRef<HTMLInputElement>(null);
  const listState = useListState();
  const { filters, update } = useListAddress(readFilters, writeFilters);
  const searchBox = useSearchBox(filters.search, (search) =>
    update({ search }, { typing: true }),
  );

  const query = {
    search: filters.search.trim() || undefined,
    category: filters.category || undefined,
    active:
      filters.situation === "" ? undefined : filters.situation === "ativo",
    sortColumn: filters.sortColumn,
    direction: filters.direction,
    page: filters.page,
  };
  const list = useLoad(JSON.stringify(query), (signal) =>
    products.list(query, { signal }),
  );

  const hasFilter =
    filters.search.trim() !== "" ||
    filters.category !== "" ||
    filters.situation !== "";
  const page = list.data;

  // The stock is another service: the list does not wait for it, and works
  // without it, with only this column saying so.
  const ids = page?.items.map((product) => product.id) ?? [];
  const stock = useLoad(`stock ${ids.join()}`, async (signal) =>
    ids.length === 0
      ? []
      : (await inventory.balances({ productIds: ids }, { signal })).items,
  );

  function availableOf(product: ProductSummary): ReactNode {
    if (stock.status === "loading") {
      return <Skeleton className="ml-auto inline-block h-4 w-8" />;
    }
    if (stock.status === "error") {
      return <span className="text-fg-muted">indisponível agora</span>;
    }
    // A product saved a moment ago may not have reached the stock yet.
    const balance = stock.data.find((row) => row.productId === product.id);
    return balance?.available ?? "—";
  }

  function clearFilters() {
    searchBox.replace("");
    update({ search: "", category: "", situation: "" });
    // The button that was pressed may disappear; focus goes to the search.
    searchRef.current?.focus();
  }

  function retry() {
    list.reload();
    // The button disappears with the error; focus goes back to the search.
    searchRef.current?.focus();
  }

  function handleSortChange(sort: SortState) {
    if (isOneOf(sort.columnId, PRODUCT_SORT_COLUMNS)) {
      update({ sortColumn: sort.columnId, direction: sort.direction });
    }
  }

  function handleSortOption(value: string) {
    const [column, direction] = value.split("-");
    if (
      isOneOf(column, PRODUCT_SORT_COLUMNS) &&
      isOneOf(direction, DIRECTIONS)
    ) {
      update({ sortColumn: column, direction });
    }
  }

  function announcement() {
    if (list.status === "loading") return "Carregando produtos…";
    if (list.status === "error" || !page) return "";
    if (page.total === 0) {
      return hasFilter
        ? "Nenhum resultado para esses filtros."
        : "Nenhum produto cadastrado ainda.";
    }
    return formatCount(page.total, "produto", "produtos");
  }

  const productHref = (product: ProductSummary) =>
    `/app/produtos/${product.id}`;

  return (
    <div className="grid gap-6">
      <ScreenHeader
        module="products"
        action={
          canManage && (
            <ButtonLink to="/app/produtos/novo" state={listState}>
              <Plus aria-hidden="true" className="size-4" />
              Novo produto
            </ButtonLink>
          )
        }
      >
        <p className="max-w-2xl text-fg-muted">
          O catálogo da empresa: os produtos ativos entram em novos pedidos.
        </p>
      </ScreenHeader>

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
          <div className="w-full sm:w-48">
            <SelectField
              label="Categoria"
              name="categoria"
              options={CATEGORY_OPTIONS}
              value={filters.category}
              onChange={(event) =>
                update({
                  category: event.target.value as ProductFilters["category"],
                })
              }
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
                  situation: event.target.value as ProductFilters["situation"],
                })
              }
            />
          </div>
          <div className="w-full sm:w-56 lg:hidden">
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
              Mude a busca, a categoria ou a situação escolhida.
            </StateMessage>
          )}

          {page && page.total === 0 && !hasFilter && (
            <StateMessage
              icon={PackageOpen}
              title="Nenhum produto cadastrado ainda"
              action={
                canManage && (
                  <ButtonLink to="/app/produtos/novo">
                    <Plus aria-hidden="true" className="size-4" />
                    Cadastrar o primeiro produto
                  </ButtonLink>
                )
              }
            >
              {canManage
                ? "Cadastre o primeiro produto para começar a montar pedidos."
                : "Os produtos aparecem aqui quando um administrador os cadastrar."}
            </StateMessage>
          )}

          {page && page.total > 0 && (
            <>
              <div className="hidden lg:block">
                <DataTable
                  caption="Produtos"
                  columns={columnsWith(availableOf)}
                  rows={page.items}
                  getRowKey={(product) => product.id}
                  getRowHref={productHref}
                  rowState={listState}
                  sort={{
                    columnId: filters.sortColumn,
                    direction: filters.direction,
                  }}
                  onSortChange={handleSortChange}
                />
              </div>
              <div className="lg:hidden">
                <CardList
                  label="Produtos"
                  rows={page.items}
                  getRowKey={(product) => product.id}
                  getRowHref={productHref}
                  rowState={listState}
                  renderCard={(product) => (
                    <ProductCard
                      product={product}
                      available={availableOf(product)}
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
            summary={`Mostrando ${page.first}–${page.last} de ${formatCount(page.total, "produto", "produtos")}`}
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
