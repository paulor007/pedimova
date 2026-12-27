import { describe, expect, expectTypeOf, it } from "vitest";

import type { Actor } from "./common";
import type { Customer } from "./customer";
import type { Id } from "./ids";
import type {
  CancellationMark,
  StockAdjustment,
  StockBalance,
  StockMovement,
  StockReservation,
} from "./inventory";
import type { Notification } from "./notification";
import type { Cancellation, Order } from "./order";
import type { OrderStatus } from "./orderStatus";
import type {
  CardCharge,
  Payment,
  PaymentConfirmation,
  PixCharge,
  ProviderAttempt,
  Refund,
} from "./payment";
import type { PaymentStatus } from "./paymentStatus";
import type { Product } from "./product";

/*
 * Examples from section 11 of the visual briefing. If a record of the
 * reference scenario can be written with the types, the model can hold it.
 */

// Examples need fixed ids; at run time an id is plain text.
function id<Entity extends string>(uuid: string): Id<Entity> {
  return uuid as Id<Entity>;
}

/** Makes the compiler check a value against a type, without using it. */
function accept<T>(value: T): T {
  return value;
}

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

// #1040: paid by card, then cancelled by the finance team, with a refund.
const order1040: Order = {
  id: id("1a2b3c4d-0000-4000-8000-000000001040"),
  number: 1040,
  customer: {
    id: id("7a1c3e5f-2b4d-4f6a-8c0e-1a3c5e7f9b2d"),
    name: "Papelaria Ponto Final Ltda",
    email: "contato.pontofinal@exemplo.com.br",
  },
  items: [
    {
      productId: id("5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a"),
      sku: "ESC-001",
      productName: "Caderno universitário 200 folhas",
      quantity: 20,
      unitPriceCents: 3290,
    },
  ],
  paymentMethod: "CARD",
  status: "CANCELLED",
  cancellation: { reason: "USER_REQUEST", note: "Cliente desistiu da compra" },
  timeline: [
    {
      kind: "STATUS_CHANGED",
      at: "2026-10-17T15:05:00-03:00",
      actor: { kind: "USER", name: "Rafael Lima", profile: "ATTENDANT" },
      status: "PENDING",
      note: null,
    },
    {
      kind: "STATUS_CHANGED",
      at: "2026-10-17T15:05:01-03:00",
      actor: { kind: "SYSTEM", area: "INVENTORY" },
      status: "AWAITING_PAYMENT",
      note: "Estoque reservado",
    },
    {
      kind: "STATUS_CHANGED",
      at: "2026-10-17T15:05:02-03:00",
      actor: { kind: "SYSTEM", area: "PAYMENTS" },
      status: "PAID",
      note: "Cartão aprovado",
    },
    {
      kind: "STATUS_CHANGED",
      at: "2026-10-18T09:30:00-03:00",
      actor: { kind: "USER", name: "Carlos Mendes", profile: "FINANCE" },
      status: "CANCELLED",
      note: "Cliente desistiu da compra",
    },
    {
      kind: "REFUND_COMPLETED",
      at: "2026-10-18T09:30:02-03:00",
      actor: { kind: "SYSTEM", area: "PAYMENTS" },
      amountCents: 65800,
      late: false,
    },
  ],
  createdAt: "2026-10-17T15:05:00-03:00",
  updatedAt: "2026-10-18T09:30:02-03:00",
  version: 5,
};

// pay_8f3a21 (#1041): PIX paid, with the repeated confirmation ignored (RN13).
const pay8f3a21: Payment = {
  id: id("8f3a21c4-5b6d-4e7f-9a0b-1c2d3e4f5a6b"),
  orderId: id("1a2b3c4d-0000-4000-8000-000000001041"),
  orderNumber: 1041,
  amountCents: 22250,
  method: "PIX",
  status: "APPROVED",
  charge: {
    providerChargeId: "pix_0041",
    pixCode: "00020126580014BR.GOV.BCB.PIX0136exemplo-pedimova-1041",
    expiresAt: "2026-10-18T09:02:03-03:00",
  },
  attempts: [
    {
      at: "2026-10-18T08:47:03-03:00",
      outcome: "CREATED",
      responseTimeMs: 180,
    },
  ],
  confirmations: [
    {
      receivedAt: "2026-10-18T08:52:41-03:00",
      providerTransactionId: "txn_0041",
      result: "APPROVED",
      outcome: "PROCESSED",
    },
    {
      receivedAt: "2026-10-18T08:52:44-03:00",
      providerTransactionId: "txn_0041",
      result: "APPROVED",
      outcome: "DUPLICATE_IGNORED",
    },
  ],
  createdAt: "2026-10-18T08:47:03-03:00",
  updatedAt: "2026-10-18T08:52:44-03:00",
};

// pay_b5e08c (#1044): the provider does not answer, so there is no charge yet.
const payB5e08c: Payment = {
  id: id("b5e08c7d-1a2b-4c3d-8e4f-5a6b7c8d9e0f"),
  orderId: id("1a2b3c4d-0000-4000-8000-000000001044"),
  orderNumber: 1044,
  amountCents: 21990,
  method: "CARD",
  status: "AWAITING_PROVIDER",
  charge: null,
  nextAttemptAt: "2026-10-19T14:31:00-03:00",
  attempts: [
    {
      at: "2026-10-19T14:26:05-03:00",
      outcome: "TIMED_OUT",
      responseTimeMs: null,
    },
    {
      at: "2026-10-19T14:26:08-03:00",
      outcome: "TIMED_OUT",
      responseTimeMs: null,
    },
    {
      at: "2026-10-19T14:26:11-03:00",
      outcome: "TIMED_OUT",
      responseTimeMs: null,
    },
    {
      at: "2026-10-19T14:26:35-03:00",
      outcome: "NOT_SENT",
      responseTimeMs: null,
    },
  ],
  confirmations: [],
  createdAt: "2026-10-19T14:26:05-03:00",
  updatedAt: "2026-10-19T14:26:35-03:00",
};

// What turns a payment into one the customer refused (RF31).
const refusal = { status: "DECLINED", declineReason: "REFUSED" } as const;

// Today's entry of detergent, by the stock clerk.
const entry: StockMovement = {
  id: id("0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"),
  productId: id("2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e"),
  kind: "ADJUSTMENT",
  quantity: 24,
  availableAfter: 56,
  at: "2026-10-19T09:10:00-03:00",
  adjustment: { type: "ENTRY", direction: "IN" },
  reason: "Reposição do fornecedor",
  actor: { kind: "USER", name: "Joana Ribeiro", profile: "STOCK_CLERK" },
};

describe("domain model", () => {
  it("holds the reference scenario of the visual briefing", () => {
    expect(customer.kind).toBe("COMPANY");
    expect(order1040.timeline).toHaveLength(5);
    expect(pay8f3a21.confirmations[1].outcome).toBe("DUPLICATE_IGNORED");
    expect(payB5e08c.charge).toBeNull();
    expect(entry.kind).toBe("ADJUSTMENT");
  });

  it("covers every order and payment situation", () => {
    expectTypeOf<Order["status"]>().toEqualTypeOf<OrderStatus>();
    expectTypeOf<Payment["status"]>().toEqualTypeOf<PaymentStatus>();
  });

  it("narrows the data by status", () => {
    // Only after checking the status may the code read the PIX deadline.
    if (pay8f3a21.method === "PIX" && pay8f3a21.status === "APPROVED") {
      expectTypeOf(pay8f3a21.charge.expiresAt).toBeString();
    }

    // A PIX the customer refused keeps the charge the provider created.
    const refusedPix: Payment = { ...pay8f3a21, ...refusal };
    if (refusedPix.method === "PIX" && refusedPix.status === "DECLINED") {
      if (refusedPix.declineReason === "REFUSED") {
        expectTypeOf(refusedPix.charge).toEqualTypeOf<PixCharge>();
      }
    }

    if (order1040.status === "CANCELLED") {
      expect(order1040.cancellation.reason).toBe("USER_REQUEST");
    }
  });

  it("refuses the combinations the rules forbid", () => {
    const { cancellation, ...notCancelled } = order1040;
    const card: CardCharge = {
      providerChargeId: "c44",
      cardLastDigits: "1111",
    };

    // @ts-expect-error -- a cancelled order always has a cancellation
    accept<Order>({ ...notCancelled, status: "CANCELLED" });

    // @ts-expect-error -- an order has at least one item (RN01)
    accept<Order>({ ...order1040, items: [] });

    // @ts-expect-error -- a person who cancels writes the reason (RF16)
    accept<Cancellation>({ reason: "USER_REQUEST", note: null });

    // @ts-expect-error -- only a person writes a note on a cancellation
    accept<Cancellation>({ reason: "PAYMENT_EXPIRED", note: "Atrasou" });

    // @ts-expect-error -- a PIX waiting for payment has its code and deadline
    accept<Payment>({ ...pay8f3a21, status: "AWAITING_PAYMENT", charge: null });

    // @ts-expect-error -- there is no charge while waiting for the provider
    accept<Payment>({ ...payB5e08c, charge: card });

    // @ts-expect-error -- a card is approved or declined at once: never expires
    accept<Payment>({ ...payB5e08c, status: "EXPIRED" });

    // @ts-expect-error -- a PIX refused by the customer had a charge (RN20)
    accept<Payment>({ ...pay8f3a21, ...refusal, charge: null });

    // @ts-expect-error -- a loss always takes units out (RF09)
    accept<StockAdjustment>({ type: "LOSS", direction: "IN" });

    expect(cancellation.reason).toBe("USER_REQUEST");
  });

  it("is replaced, never changed in place", () => {
    // Never called: the compiler checks each line, nothing runs.
    accept((order: Order, payment: Payment, customer: Customer) => {
      // @ts-expect-error -- an order is replaced, never changed in place
      order.status = "PAID";
      // @ts-expect-error -- so are its items
      order.items[0].quantity = 2;
      // @ts-expect-error -- its customer copy
      order.customer.name = "";
      // @ts-expect-error -- and its history
      order.timeline[0].at = "";
      // @ts-expect-error -- a payment is replaced too
      payment.amountCents = 0;
      // @ts-expect-error -- a customer and its address
      customer.address.city = "";
    });

    accept((cancellation: Cancellation, actor: Actor, product: Product) => {
      // @ts-expect-error -- a cancellation is never rewritten
      cancellation.reason = "USER_REQUEST";
      // @ts-expect-error -- nor who did something
      actor.kind = "SYSTEM";
      // @ts-expect-error -- a product is replaced
      product.priceCents = 0;
    });

    accept(
      (
        balance: StockBalance,
        reservation: StockReservation,
        mark: CancellationMark,
        movement: StockMovement,
        adjustment: StockAdjustment,
      ) => {
        // @ts-expect-error -- a balance is replaced
        balance.physical = 0;
        // @ts-expect-error -- a reservation is replaced
        reservation.status = "RELEASED";
        // @ts-expect-error -- and so are its items
        reservation.items[0].quantity = 0;
        // @ts-expect-error -- a mark is never moved
        mark.markedAt = "";
        // @ts-expect-error -- history lines are never changed
        movement.quantity = 0;
        // @ts-expect-error -- nor the adjustment they record
        adjustment.type = "ENTRY";
      },
    );

    accept(
      (
        pix: PixCharge,
        card: CardCharge,
        attempt: ProviderAttempt,
        confirmation: PaymentConfirmation,
        refund: Refund,
        notification: Notification,
      ) => {
        // @ts-expect-error -- a charge is never changed
        pix.expiresAt = "";
        // @ts-expect-error -- in either method
        card.cardLastDigits = "";
        // @ts-expect-error -- attempts are history
        attempt.outcome = "CREATED";
        // @ts-expect-error -- confirmations too
        confirmation.outcome = "PROCESSED";
        // @ts-expect-error -- a refund happens once
        refund.late = true;
        // @ts-expect-error -- a notification is replaced
        notification.status = "SENT";
      },
    );
  });
});
