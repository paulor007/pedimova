import { vi } from "vitest";

import type { UserActor } from "../../../domain/common";
import type { CustomerId, OrderId, ProductId } from "../../../domain/ids";
import type { CancellationReason } from "../../../domain/order";
import { orderIndicators } from "../../../domain/orderIndicators";
import type { OrderStatus } from "../../../domain/orderStatus";
import { paginate } from "../../../lib/pagination";
import type {
  OrderDetail,
  OrderRecord,
  OrderQuery,
  OrderService,
  OrderToChange,
} from "../../../services/orderService";
import { ServiceError } from "../../../services/serviceCall";

/*
 * For the tests of the screens of orders: orders kept in memory behind the
 * contract, with the versions, the key of a creation and the "nothing
 * changed" of the API.
 */

export const ANA_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0101" as CustomerId;
export const BOTTLE_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0001" as ProductId;
export const PAN_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0002" as ProductId;

const BRUNO: UserActor = {
  kind: "USER",
  name: "Bruno Dias",
  profile: "ATTENDANT",
};

const JOANA: UserActor = {
  kind: "USER",
  name: "Joana Ribeiro",
  profile: "STOCK_CLERK",
};

/** An order of Ana with three bottles, as it was just created. */
export function orderOf(
  number: number,
  changes: Partial<OrderRecord> = {},
): OrderRecord {
  const createdAt = changes.createdAt ?? "2026-12-28T14:30:00Z";
  return {
    id: `0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f${String(number).padStart(4, "0")}` as OrderId,
    number,
    createdAt,
    updatedAt: createdAt,
    customer: { id: ANA_ID, name: "Ana Souza" },
    items: [
      {
        productId: BOTTLE_ID,
        sku: "COZ-001",
        productName: "Garrafa térmica 1 L",
        quantity: 3,
        unitPriceCents: 8990,
      },
    ],
    itemCount: 3,
    totalCents: 26970,
    paymentMethod: "PIX",
    status: "PENDING",
    labSession: null,
    timeline: [
      {
        kind: "STATUS_CHANGED",
        at: createdAt,
        actor: BRUNO,
        status: "PENDING",
        note: null,
      },
    ],
    cancellationReason: null,
    trackingCode: null,
    version: 0,
    ...changes,
  };
}

const detailOf = (order: OrderRecord): OrderDetail => ({ order });

export function ordersApi(initial: readonly OrderRecord[] = []) {
  const saved = new Map(
    initial.map((order) => [order.number, detailOf(order)]),
  );
  const byKey = new Map<string, number>();

  /** The stock, the platform or a person moves the order on. */
  function move(
    number: number,
    status: OrderStatus,
    {
      actor = { kind: "SYSTEM", area: "INVENTORY" },
      note = null,
      reason = null,
      trackingCode = null,
    }: {
      actor?: OrderRecord["timeline"][number]["actor"];
      note?: string | null;
      reason?: CancellationReason | null;
      trackingCode?: string | null;
    } = {},
  ) {
    const { order } = saved.get(number)!;
    const at = "2026-12-28T14:30:02Z";
    const moved = detailOf({
      ...order,
      status,
      cancellationReason: reason,
      trackingCode: trackingCode ?? order.trackingCode,
      updatedAt: at,
      version: order.version + 1,
      timeline: [
        ...order.timeline,
        { kind: "STATUS_CHANGED", at, actor, status, note },
      ],
    });
    saved.set(number, moved);
    return moved;
  }

  /** The payments say that the money went back (RN22, RN25). */
  function refund(number: number, late: boolean) {
    const { order } = saved.get(number)!;
    saved.set(
      number,
      detailOf({
        ...order,
        version: order.version + 1,
        timeline: [
          ...order.timeline,
          {
            kind: "REFUND_COMPLETED",
            at: "2026-12-28T14:35:00Z",
            actor: { kind: "SYSTEM", area: "PAYMENTS" },
            amountCents: order.totalCents,
            late,
          },
        ],
      }),
    );
  }

  /** What a person asks for, over the version they were looking at. */
  function change(
    { number, version }: OrderToChange,
    ...changes: Parameters<typeof move> extends [number, ...infer Rest]
      ? Rest
      : never
  ) {
    if (saved.get(number)?.order.version !== version) {
      throw new ServiceError(
        "OUTDATED",
        "A situação deste pedido mudou. Confira antes de continuar.",
      );
    }
    return move(number, ...changes);
  }

  /** The orders that pass the filters of the list. */
  function counted(query: OrderQuery): OrderRecord[] {
    return [...saved.values()]
      .map(({ order }) => order)
      .filter(
        (order) =>
          (!query.search || String(order.number).includes(query.search)) &&
          (!query.statuses || query.statuses.includes(order.status)) &&
          (!query.customerId || order.customer.id === query.customerId) &&
          (query.lab === undefined ||
            query.lab === (order.labSession !== null)) &&
          (query.labSession ?? order.labSession) === order.labSession &&
          (!query.createdFrom ||
            Date.parse(order.createdAt) >= Date.parse(query.createdFrom)) &&
          (!query.createdBefore ||
            Date.parse(order.createdAt) < Date.parse(query.createdBefore)),
      );
  }

  const service = {
    list: vi.fn<OrderService["list"]>(async (query) => {
      const rows = counted(query).toSorted((a, b) => b.number - a.number);
      return paginate(rows, query.page ?? 1, 20);
    }),
    get: vi.fn<OrderService["get"]>(async (number, { known } = {}) => {
      const detail = saved.get(number) ?? null;
      return known && detail?.order.version === known.order.version
        ? known
        : detail;
    }),
    create: vi.fn<OrderService["create"]>(async (draft) => {
      const before = byKey.get(draft.key);
      if (before !== undefined) {
        return saved.get(before)!;
      }
      const number = 1042 + byKey.size;
      byKey.set(draft.key, number);
      const detail = detailOf(orderOf(number));
      saved.set(number, detail);
      return detail;
    }),
    startPicking: vi.fn<OrderService["startPicking"]>(async (order) =>
      change(order, "PICKING", { actor: JOANA }),
    ),
    ship: vi.fn<OrderService["ship"]>(async (order, trackingCode) =>
      change(order, "SHIPPED", { actor: JOANA, trackingCode }),
    ),
    confirmDelivery: vi.fn<OrderService["confirmDelivery"]>(async (order) =>
      change(order, "DELIVERED", { actor: JOANA }),
    ),
    cancel: vi.fn<OrderService["cancel"]>(async (order, reason) =>
      change(order, "CANCELLED", {
        actor: BRUNO,
        note: reason,
        reason: "USER_REQUEST",
      }),
    ),
    indicators: vi.fn<OrderService["indicators"]>(async (which) =>
      orderIndicators(counted(which)),
    ),
    countByCustomer: vi.fn<OrderService["countByCustomer"]>(
      async (customers) =>
        new Map(
          customers.map((customerId) => [
            customerId,
            counted({ customerId }).length,
          ]),
        ),
    ),
  } satisfies OrderService;

  return { service, saved, move, refund };
}
