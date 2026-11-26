import {
  CircleAlert,
  PackageOpen,
  Plus,
  RotateCw,
  SearchX,
} from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { SelectField } from "../../components/ui/SelectField";
import { Skeleton } from "../../components/ui/Skeleton";
import { StateMessage } from "../../components/ui/StateMessage";
import { TextField } from "../../components/ui/TextField";
import { formatCount } from "../../lib/count";
import { formatCents } from "../../lib/money";
import { normalizeText } from "../../lib/text";
import { wait } from "../../lib/wait";

type DemoProduct = {
  sku: string;
  name: string;
  category: string;
  priceCents: number;
};

const DEMO_PRODUCTS: readonly DemoProduct[] = [
  {
    sku: "COZ-001",
    name: "Garrafa térmica 1 L",
    category: "Cozinha",
    priceCents: 8990,
  },
  {
    sku: "COZ-002",
    name: "Jogo de facas inox, 6 peças",
    category: "Cozinha",
    priceCents: 14900,
  },
  {
    sku: "ESC-001",
    name: "Caderno universitário 200 folhas",
    category: "Escritório",
    priceCents: 3290,
  },
  {
    sku: "ESC-002",
    name: "Cadeira de escritório ergonômica",
    category: "Escritório",
    priceCents: 129900,
  },
  {
    sku: "LIM-001",
    name: "Detergente neutro 5 L",
    category: "Limpeza",
    priceCents: 3870,
  },
  {
    sku: "ELE-001",
    name: "Cafeteira elétrica 30 xícaras",
    category: "Eletroportáteis",
    priceCents: 21990,
  },
];

type ListStatus = "loading" | "ready" | "empty" | "error";

const STATUS_OPTIONS = [
  { value: "ready", label: "Com produtos" },
  { value: "loading", label: "Carregando" },
  { value: "empty", label: "Nenhum produto cadastrado" },
  { value: "error", label: "Falha ao carregar" },
] as const;

/** Placeholder rows in the shape of the product rows. */
function ProductRowsSkeleton() {
  return (
    <ul aria-hidden="true" className="divide-y divide-line">
      {[1, 2, 3, 4].map((row) => (
        <li key={row} className="flex items-center justify-between gap-4 py-3">
          <div className="grid min-w-0 flex-1 gap-2">
            <Skeleton className="h-4 w-full max-w-64" />
            <Skeleton className="h-3 w-28 max-w-full" />
          </div>
          <Skeleton className="h-4 w-20 shrink-0" />
        </li>
      ))}
    </ul>
  );
}

/** A product list in each of its states: loading, empty, filtered, failed. */
export function ListStatesSection() {
  const searchRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<ListStatus>("ready");
  const [search, setSearch] = useState("");

  // Every change of situation gets a new number, so a retry that finishes
  // late can tell that a newer choice was made in the meantime.
  const latestChange = useRef(0);

  const term = normalizeText(search);
  const products = status === "ready" ? DEMO_PRODUCTS : [];
  const visible = products.filter(
    (product) =>
      normalizeText(product.name).includes(term) ||
      normalizeText(product.sku).includes(term),
  );

  // With a filter applied, an empty answer means "nothing matches".
  const hasFilter = term !== "";
  const isEmpty =
    (status === "ready" || status === "empty") && visible.length === 0;

  function announcement() {
    if (status === "loading") {
      return "Carregando produtos…";
    }

    if (status === "error") {
      // The error message announces itself.
      return "";
    }

    if (isEmpty) {
      return hasFilter
        ? "Nenhum resultado para esses filtros."
        : "Nenhum produto cadastrado ainda.";
    }

    return formatCount(visible.length, "produto", "produtos");
  }

  function clearFilters() {
    setSearch("");
    // The button that was pressed disappears; focus goes back to the search.
    searchRef.current?.focus();
  }

  function chooseStatus(next: ListStatus) {
    latestChange.current += 1;
    setStatus(next);
  }

  async function retry() {
    chooseStatus("loading");
    const thisChange = latestChange.current;

    // The button disappears with the error; focus goes back to the search.
    searchRef.current?.focus();
    await wait(1500);

    // Another situation was chosen while waiting: the newer choice wins.
    if (thisChange !== latestChange.current) {
      return;
    }

    setStatus("ready");
  }

  return (
    <section id="estados-de-lista" className="mt-12">
      <h2 className="text-xl font-semibold">Estados de lista</h2>
      <p className="mt-1 text-sm text-fg-muted">
        Carregando, vazia, vazia por filtro e com falha: a lista nunca fica em
        branco.
      </p>

      <Card className="mt-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Situação simulada"
            name="status"
            options={STATUS_OPTIONS}
            value={status}
            onChange={(event) => chooseStatus(event.target.value as ListStatus)}
            hint="Só para a demonstração."
          />

          <TextField
            ref={searchRef}
            label="Buscar produto"
            name="search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            hint="Por nome ou SKU."
          />
        </div>

        <div
          aria-busy={status === "loading"}
          className="mt-6 rounded-card border border-line px-4"
        >
          {status === "loading" && <ProductRowsSkeleton />}

          {status === "error" && (
            <StateMessage
              role="alert"
              tone="danger"
              icon={CircleAlert}
              title="Não foi possível carregar os produtos."
              action={
                <Button variant="secondary" onClick={retry}>
                  <RotateCw aria-hidden="true" className="size-4" />
                  Tentar de novo
                </Button>
              }
            >
              Confira a conexão e tente de novo. A busca continua como estava.
            </StateMessage>
          )}

          {isEmpty && hasFilter && (
            <StateMessage
              icon={SearchX}
              title="Nenhum resultado para esses filtros"
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Limpar filtros
                </Button>
              }
            >
              Nenhum produto tem “{search.trim()}” no nome ou no SKU.
            </StateMessage>
          )}

          {isEmpty && !hasFilter && (
            <StateMessage
              icon={PackageOpen}
              title="Nenhum produto cadastrado ainda"
              action={
                <Button>
                  <Plus aria-hidden="true" className="size-4" />
                  Cadastrar produto
                </Button>
              }
            >
              Cadastre o primeiro produto para começar a montar pedidos.
            </StateMessage>
          )}

          {visible.length > 0 && (
            <ul className="divide-y divide-line">
              {visible.map((product) => (
                <li
                  key={product.sku}
                  className="flex items-center justify-between gap-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg">
                      {product.name}
                    </p>
                    <p className="text-xs text-fg-muted">
                      {product.sku} · {product.category}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm text-fg tabular-nums">
                    {formatCents(product.priceCents)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Always present, so every change of state is read aloud */}
        <p aria-live="polite" className="sr-only">
          {announcement()}
        </p>
      </Card>
    </section>
  );
}
