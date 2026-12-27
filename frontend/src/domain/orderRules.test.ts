import { describe, expect, it } from "vitest";

import type { UserActor } from "./common";
import type { Customer } from "./customer";
import type { Id } from "./ids";
import type { Order } from "./order";
import {
  allowedActions,
  cancelBySystem,
  cancelByUser,
  canTransition,
  confirmDelivery,
  createOrder,
  markPaid,
  markShipped,
  markStockReserved,
  ORDER_TRANSITIONS,
  orderTotalCents,
  recordRefund,
  startPicking,
  type NewOrder,
  type OrderAction,
} from "./orderRules";
import { ORDER_STATUSES, type OrderStatus } from "./orderStatus";
import type { Product } from "./product";
import { valueOrThrow } from "./rule";
import { USER_PROFILES, type UserProfile } from "./userProfile";

function id<Entity extends string>(uuid: string): Id<Entity> {
  return uuid as Id<Entity>;
}

const AT = "2026-10-19T11:20:00-03:00";
const LATER = "2026-10-19T11:30:00-03:00";

const attendant: UserActor = {
  kind: "USER",
  name: "Rafael Lima",
  profile: "ATTENDANT",
};

const clerk: UserActor = {
  kind: "USER",
  name: "Joana Ribeiro",
  profile: "STOCK_CLERK",
};

const finance: UserActor = {
  kind: "USER",
  name: "Carlos Mendes",
  profile: "FINANCE",
};

const customer: Customer = {
  id: id("6f0b2c1e-8a4d-4e3b-9c7a-1d2e3f4a5b6c"),
  kind: "COMPANY",
  name: "Empório Serra Azul Ltda",
  document: "11222333000181",
  email: "compras.serraazul@exemplo.com.br",
  phone: "3135550101",
  address: {
    postalCode: "30110000",
    street: "Rua das Acácias",
    number: "120",
    complement: null,
    district: "Centro",
    city: "Belo Horizonte",
    state: "MG",
  },
  active: true,
  inUse: true,
  createdAt: "2026-09-02T10:00:00-03:00",
  updatedAt: "2026-09-02T10:00:00-03:00",
  version: 1,
};

function product(
  uuid: string,
  sku: string,
  name: string,
  priceCents: number,
): Product {
  return {
    id: id(uuid),
    sku,
    name,
    description: "",
    category: "OFFICE",
    priceCents,
    minimumStock: 5,
    active: true,
    inUse: true,
    createdAt: "2026-09-01T10:00:00-03:00",
    updatedAt: "2026-09-01T10:00:00-03:00",
    version: 1,
  };
}

// #1042 of the briefing: 1 chair and 5 notebooks, R$ 1.463,50.
const chair = product(
  "11111111-1111-4111-8111-111111111111",
  "ESC-002",
  "Cadeira de escritório ergonômica",
  129900,
);

const notebook = product(
  "22222222-2222-4222-8222-222222222222",
  "ESC-001",
  "Caderno universitário 200 folhas",
  3290,
);

const newOrder: NewOrder = {
  id: id("1a2b3c4d-0000-4000-8000-000000001042"),
  number: 1042,
  customer,
  lines: [
    { productId: chair.id, quantity: 1 },
    { productId: notebook.id, quantity: 5 },
  ],
  paymentMethod: "CARD",
  products: [chair, notebook],
  actor: attendant,
  at: AT,
};

/** The #1042 order moved, through the rules themselves, to the status asked. */
function orderIn(status: OrderStatus): Order {
  const pending = valueOrThrow(createOrder(newOrder));
  const steps: Record<OrderStatus, () => Order> = {
    PENDING: () => pending,
    AWAITING_PAYMENT: () => valueOrThrow(markStockReserved(pending, AT)),
    PAID: () => valueOrThrow(markPaid(steps.AWAITING_PAYMENT(), AT)),
    PICKING: () => valueOrThrow(startPicking(steps.PAID(), clerk, AT)),
    SHIPPED: () =>
      valueOrThrow(markShipped(steps.PICKING(), clerk, "OF483920175BR", AT)),
    DELIVERED: () => valueOrThrow(confirmDelivery(steps.SHIPPED(), clerk, AT)),
    CANCELLED: () =>
      valueOrThrow(cancelBySystem(pending, "INSUFFICIENT_STOCK", AT)),
  };
  return steps[status]();
}

describe("orderTotalCents (RN04)", () => {
  it("adds quantity × unit price", () => {
    expect(orderTotalCents(orderIn("PENDING").items)).toBe(146350);
  });
});

describe("ORDER_TRANSITIONS (section 4, RN16)", () => {
  const allowed = new Set([
    "PENDING→AWAITING_PAYMENT",
    "PENDING→CANCELLED",
    "AWAITING_PAYMENT→PAID",
    "AWAITING_PAYMENT→CANCELLED",
    "PAID→PICKING",
    "PAID→CANCELLED",
    "PICKING→SHIPPED",
    "PICKING→CANCELLED",
    "SHIPPED→DELIVERED",
  ]);

  const pairs = ORDER_STATUSES.flatMap((from) =>
    ORDER_STATUSES.map((to) => [from, to] as const),
  );

  it.each(pairs)("%s → %s follows the specification", (from, to) => {
    expect(canTransition(from, to)).toBe(allowed.has(`${from}→${to}`));
  });

  it("lists each situation once", () => {
    expect(Object.keys(ORDER_TRANSITIONS)).toEqual(ORDER_STATUSES);
  });
});

describe("createOrder (RN01-RN03)", () => {
  it("creates a Pending order with the prices of the moment", () => {
    const order = orderIn("PENDING");

    expect(order).toMatchObject({
      number: 1042,
      status: "PENDING",
      version: 1,
      customer: { id: customer.id, name: customer.name, email: customer.email },
    });

    expect(order.items[0]).toEqual({
      productId: chair.id,
      sku: "ESC-002",
      productName: "Cadeira de escritório ergonômica",
      quantity: 1,
      unitPriceCents: 129900,
    });

    expect(order.timeline).toEqual([
      {
        kind: "STATUS_CHANGED",
        at: AT,
        actor: attendant,
        status: "PENDING",
        note: null,
      },
    ]);
  });

  it.each([
    ["NOT_ALLOWED", { actor: clerk }],
    ["CUSTOMER_INACTIVE", { customer: { ...customer, active: false } }],
    ["NO_ITEMS", { lines: [] }],
    ["INVALID_QUANTITY", { lines: [{ productId: chair.id, quantity: 0 }] }],
    ["INVALID_QUANTITY", { lines: [{ productId: chair.id, quantity: 1.5 }] }],
    [
      "REPEATED_PRODUCT",
      {
        lines: [
          { productId: chair.id, quantity: 1 },
          { productId: chair.id, quantity: 2 },
        ],
      },
    ],
    ["PRODUCT_UNAVAILABLE", { products: [{ ...chair, active: false }] }],
    ["PRODUCT_UNAVAILABLE", { products: [] }],
  ] as const)("refuses with %s", (refusal, change) => {
    expect(createOrder({ ...newOrder, ...change })).toEqual({
      ok: false,
      refusal,
    });
  });
});

describe("automatic steps (RN24)", () => {
  // Each step accepts exactly the situations the table allows.
  it.each(ORDER_STATUSES)("from %s, follows the table", (status) => {
    const order = orderIn(status);

    expect(markStockReserved(order, LATER).ok).toBe(
      canTransition(status, "AWAITING_PAYMENT"),
    );
    expect(markPaid(order, LATER).ok).toBe(canTransition(status, "PAID"));
  });

  it.each([
    ["CARD", "Cartão aprovado"],
    ["PIX", "PIX recebido"],
  ] as const)(
    "records the payment by %s in the history (RN16)",
    (paymentMethod, note) => {
      const pending = valueOrThrow(createOrder({ ...newOrder, paymentMethod }));
      const paid = valueOrThrow(
        markPaid(valueOrThrow(markStockReserved(pending, AT)), LATER),
      );

      expect(paid.version).toBe(3);
      expect(paid.timeline.at(-1)).toEqual({
        kind: "STATUS_CHANGED",
        at: LATER,
        actor: { kind: "SYSTEM", area: "PAYMENTS" },
        status: "PAID",
        note,
      });
    },
  );

  // Written from section 4, not from the table in the code.
  it.each([
    ["INSUFFICIENT_STOCK", "PENDING", "INVENTORY", "Estoque insuficiente"],
    ["PAYMENT_DECLINED", "AWAITING_PAYMENT", "PAYMENTS", "Pagamento recusado"],
    ["PAYMENT_EXPIRED", "AWAITING_PAYMENT", "PAYMENTS", "Pagamento expirado"],
    [
      "PROVIDER_UNAVAILABLE",
      "AWAITING_PAYMENT",
      "PAYMENTS",
      "Provedor de pagamento indisponível",
    ],
  ] as const)("cancels with %s only from %s", (reason, from, area, label) => {
    for (const status of ORDER_STATUSES) {
      const result = cancelBySystem(orderIn(status), reason, LATER);
      expect(result.ok, status).toBe(status === from);
    }

    const cancelled = valueOrThrow(
      cancelBySystem(orderIn(from), reason, LATER),
    );

    expect(cancelled).toMatchObject({
      status: "CANCELLED",
      cancellation: { reason, note: null },
      updatedAt: LATER,
    });

    expect(cancelled.timeline.at(-1)).toMatchObject({
      actor: { kind: "SYSTEM", area },
      note: label,
    });
  });
});

describe("actions of people (RF15, RF16)", () => {
  const ACTIONS: Record<
    OrderAction,
    (order: Order, actor: UserActor) => boolean
  > = {
    START_PICKING: (order, actor) => startPicking(order, actor, LATER).ok,
    SHIP: (order, actor) => markShipped(order, actor, null, LATER).ok,
    DELIVER: (order, actor) => confirmDelivery(order, actor, LATER).ok,
    CANCEL: (order, actor) =>
      cancelByUser(order, actor, "Cliente desistiu", LATER).ok,
  };

  // The buttons shown are exactly the actions that work: 4 × 7 × 4 cases.
  it.each(ORDER_STATUSES)(
    "from %s, the buttons match the actions",
    (status) => {
      const order = orderIn(status);

      for (const profile of USER_PROFILES) {
        const actor: UserActor = { kind: "USER", name: "Teste", profile };
        const shown = allowedActions(order, profile);

        for (const [action, works] of Object.entries(ACTIONS)) {
          expect(works(order, actor), `${profile} ${action}`).toBe(
            shown.includes(action as OrderAction),
          );
        }
      }
    },
  );

  // Written by hand from RF02, RF15, RF16 and RN15, not from ACTION_PERMISSIONS:
  // an answer that does not depend on the code it checks.
  const EXPECTED: Record<
    OrderStatus,
    Record<UserProfile, readonly OrderAction[]>
  > = {
    PENDING: {
      ADMIN: ["CANCEL"],
      ATTENDANT: ["CANCEL"],
      STOCK_CLERK: [],
      FINANCE: [],
    },
    AWAITING_PAYMENT: {
      ADMIN: ["CANCEL"],
      ATTENDANT: ["CANCEL"],
      STOCK_CLERK: [],
      FINANCE: [],
    },
    PAID: {
      ADMIN: ["START_PICKING", "CANCEL"],
      ATTENDANT: [],
      STOCK_CLERK: ["START_PICKING"],
      FINANCE: ["CANCEL"],
    },
    PICKING: {
      ADMIN: ["SHIP", "CANCEL"],
      ATTENDANT: [],
      STOCK_CLERK: ["SHIP"],
      FINANCE: ["CANCEL"],
    },
    SHIPPED: {
      ADMIN: ["DELIVER"],
      ATTENDANT: [],
      STOCK_CLERK: ["DELIVER"],
      FINANCE: [],
    },
    DELIVERED: { ADMIN: [], ATTENDANT: [], STOCK_CLERK: [], FINANCE: [] },
    CANCELLED: { ADMIN: [], ATTENDANT: [], STOCK_CLERK: [], FINANCE: [] },
  };

  it.each(ORDER_STATUSES)(
    "from %s, offers what the permission matrix says",
    (status) => {
      const order = orderIn(status);

      for (const profile of USER_PROFILES) {
        expect(allowedActions(order, profile), profile).toEqual(
          EXPECTED[status][profile],
        );
      }
    },
  );

  it("never cancels after shipping (RN15)", () => {
    expect(
      cancelByUser(orderIn("SHIPPED"), finance, "Cliente desistiu", LATER),
    ).toEqual({ ok: false, refusal: "WRONG_STATUS" });
  });

  it.each(["", "   "])("asks for a reason: %j (RF16)", (note) => {
    expect(cancelByUser(orderIn("PENDING"), attendant, note, LATER)).toEqual({
      ok: false,
      refusal: "NOTE_REQUIRED",
    });
  });

  it("cancels a paid order with the reason written by the person", () => {
    const cancelled = valueOrThrow(
      cancelByUser(orderIn("PICKING"), finance, "  Cliente desistiu  ", LATER),
    );

    expect(cancelled).toMatchObject({
      status: "CANCELLED",
      cancellation: { reason: "USER_REQUEST", note: "Cliente desistiu" },
    });

    // Nothing from the previous situation is left behind.
    expect(Object.keys(cancelled).sort()).toEqual(
      [...Object.keys(orderIn("PICKING")), "cancellation"].sort(),
    );
  });

  it("keeps a blank tracking code as no code", () => {
    const shipped = valueOrThrow(
      markShipped(orderIn("PICKING"), clerk, "   ", LATER),
    );

    expect(shipped).toMatchObject({ status: "SHIPPED", trackingCode: null });
  });

  it("goes through the main path with one history line per step", () => {
    const delivered = orderIn("DELIVERED");

    expect(delivered).toMatchObject({
      status: "DELIVERED",
      trackingCode: "OF483920175BR",
      version: 6,
    });

    expect(
      delivered.timeline.map((entry) =>
        entry.kind === "STATUS_CHANGED" ? entry.status : entry.kind,
      ),
    ).toEqual([
      "PENDING",
      "AWAITING_PAYMENT",
      "PAID",
      "PICKING",
      "SHIPPED",
      "DELIVERED",
    ]);
  });
});

describe("recordRefund (RN22, RN25)", () => {
  it("records the refund once", () => {
    const cancelled = valueOrThrow(
      cancelByUser(orderIn("PAID"), finance, "Cliente desistiu", LATER),
    );

    const refunded = valueOrThrow(
      recordRefund(cancelled, 146350, false, LATER),
    );

    expect(refunded.timeline.at(-1)).toEqual({
      kind: "REFUND_COMPLETED",
      at: LATER,
      actor: { kind: "SYSTEM", area: "PAYMENTS" },
      amountCents: 146350,
      late: false,
    });

    expect(recordRefund(refunded, 146350, false, LATER)).toEqual({
      ok: false,
      refusal: "ALREADY_DONE",
    });
  });

  it("only for a cancelled order", () => {
    expect(recordRefund(orderIn("PAID"), 146350, false, LATER)).toEqual({
      ok: false,
      refusal: "WRONG_STATUS",
    });
  });
});
