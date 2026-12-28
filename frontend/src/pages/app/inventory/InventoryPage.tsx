import { Link, useSearchParams } from "react-router";

import { ScreenHeader } from "../../../components/app/ScreenHeader";
import { cn } from "../../../lib/cn";
import { BalancesTab } from "./BalancesTab";
import {
  INVENTORY_PATH,
  isMovementsTab,
  movementsPath,
} from "./inventoryPaths";
import { MovementsTab } from "./MovementsTab";

/** T11: the balance of each product, and the history of what changed it. */
export function InventoryPage() {
  const [params] = useSearchParams();
  const showsMovements = isMovementsTab(params);

  return (
    <div className="grid gap-6">
      <ScreenHeader module="inventory">
        <p className="max-w-2xl text-fg-muted">
          O que há de cada produto, o que já está prometido a pedidos e tudo o
          que mudou esses números.
        </p>
      </ScreenHeader>

      {/* Two addresses, so each tab can be shared and Back works. */}
      <nav aria-label="Partes do estoque">
        <ul className="inline-flex gap-1 rounded-control border border-line bg-surface p-1">
          <TabLink to={INVENTORY_PATH} current={!showsMovements}>
            Saldos
          </TabLink>
          <TabLink to={movementsPath()} current={showsMovements}>
            Movimentações
          </TabLink>
        </ul>
      </nav>

      {showsMovements ? <MovementsTab /> : <BalancesTab />}
    </div>
  );
}

function TabLink({
  to,
  current,
  children,
}: {
  to: string;
  current: boolean;
  children: string;
}) {
  return (
    <li>
      <Link
        to={to}
        preventScrollReset
        aria-current={current ? "page" : undefined}
        className={cn(
          "inline-flex h-11 items-center rounded-control px-4 text-sm font-medium transition-colors lg:h-9",
          current ? "bg-surface-raised text-fg" : "text-fg-muted hover:text-fg",
        )}
      >
        {children}
      </Link>
    </li>
  );
}
