import { useSearchParams } from "react-router";

import { Card } from "../../../components/ui/Card";
import { Skeleton } from "../../../components/ui/Skeleton";
import { TextLink } from "../../../components/ui/TextLink";
import { can } from "../../../domain/permissions";
import type { UserProfile } from "../../../domain/userProfile";
import { startOfDay } from "../../../lib/dates";
import { readChoice } from "../../../lib/searchParams";
import { useServices } from "../../../services/servicesContext";
import { ORDERS_PATH } from "../orders/orderPaths";
import { ExpiringCharges, LowStock } from "./Attention";
import {
  KeyFigures,
  KeyFiguresPlaceholder,
  OrdersByStatus,
} from "./Indicators";
import { LatestOrders } from "./LatestOrders";
import { PanelPart } from "./PanelPart";
import { PeriodChoice } from "./PeriodChoice";
import {
  DEFAULT_PERIOD,
  firstDay,
  PERIOD,
  PERIODS,
  type Period,
} from "./period";
import { useFreshLoad } from "./useFreshLoad";

/** T03 asks for the last 10 orders. */
const LATEST = 10;

/** The operation now (RF26): each part from the service that knows it. */
export function OperationPanel({ profile }: { profile: UserProfile }) {
  const { orders } = useServices();
  const [params, setParams] = useSearchParams();
  const period = readChoice(params, "periodo", PERIODS, DEFAULT_PERIOD);
  const indicators = useFreshLoad(period, async (signal) => {
    // The day of now, also for a panel left open past midnight.
    const from = firstDay(period, Date.now());
    return {
      from,
      numbers: await orders.indicators(
        { createdFrom: startOfDay(from) },
        { signal },
      ),
    };
  });
  const latest = useFreshLoad("latest", async (signal) =>
    (await orders.list({}, { signal })).items.slice(0, LATEST),
  );
  const seesPayments = can(profile, "payments:view");
  const seesStock = can(profile, "inventory:view");
  const { hint } = PERIOD[period];

  function choose(next: Period) {
    setParams(next === DEFAULT_PERIOD ? {} : { periodo: next }, {
      replace: true,
    });
  }

  function announcement() {
    if (indicators.value !== undefined) return `Indicadores: ${hint}.`;
    return indicators.error === undefined ? "Carregando os indicadores…" : "";
  }

  return (
    <section aria-labelledby="painel-operacao" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="grid gap-1">
          <h2 id="painel-operacao" className="text-lg font-semibold">
            Operação
          </h2>
          <p className="text-sm text-fg-muted">
            Os pedidos criados no período, na situação em que estão agora.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {indicators.value !== undefined && indicators.error === undefined && (
            <p className="flex items-center gap-2 text-sm text-fg-muted">
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-success motion-safe:animate-pulse"
              />
              Atualizado agora
            </p>
          )}
          <PeriodChoice value={period} onChange={choose} />
        </div>
      </div>

      {/* Always present, so another period is read aloud, and a new reading is not */}
      <p aria-live="polite" className="sr-only">
        {announcement()}
      </p>

      <div>
        <PanelPart part={indicators} placeholder={<KeyFiguresPlaceholder />}>
          {({ numbers }) => <KeyFigures indicators={numbers} period={hint} />}
        </PanelPart>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr] lg:grid-rows-[auto_1fr]">
        {/* It fails with the numbers above, which already say so. */}
        {(indicators.value !== undefined || indicators.error === undefined) && (
          <Card className="min-w-0">
            <h3 className="mb-3 font-semibold">Pedidos por situação</h3>
            {indicators.value ? (
              <OrdersByStatus
                indicators={indicators.value.numbers}
                from={indicators.value.from}
              />
            ) : (
              <Skeleton className="h-64" />
            )}
          </Card>
        )}

        {(seesPayments || seesStock) && (
          <Card className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <h3 className="mb-4 font-semibold">Precisa de atenção</h3>
            <div className="grid gap-6">
              {seesPayments && <ExpiringCharges />}
              {seesStock && <LowStock />}
            </div>
          </Card>
        )}

        <Card className="min-w-0 lg:col-start-1">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-3">
            <h3 className="font-semibold">Últimos pedidos</h3>
            <TextLink to={ORDERS_PATH} className="text-sm">
              Ver todos os pedidos
            </TextLink>
          </div>
          <PanelPart part={latest} placeholder={<Skeleton className="h-64" />}>
            {(rows) => <LatestOrders orders={rows} />}
          </PanelPart>
        </Card>
      </div>
    </section>
  );
}
