import type { IsoDateTime } from "../domain/common";
import type { Customer } from "../domain/customer";
import { parseId, type Id, type OrderId, type ProductId } from "../domain/ids";
import type { StockBalance, StockReservation } from "../domain/inventory";
import {
  adjustStock,
  deductReservation,
  releaseForCancellation,
  reserveStock,
  type StockChange,
} from "../domain/inventoryRules";
import { firstSend, retrySend } from "../domain/notificationRules";
import type { Order } from "../domain/order";
import {
  cancelBySystem,
  cancelByUser,
  confirmDelivery,
  createOrder,
  markPaid,
  markShipped,
  markStockReserved,
  orderTotalCents,
  recordRefund,
  startPicking,
} from "../domain/orderRules";
import type { Payment } from "../domain/payment";
import {
  cancellationReasonFor,
  cancelPayment,
  expirePix,
  receiveConfirmation,
  recordCardAnswer,
  recordPixCharge,
  recordProviderFailure,
  requestPayment,
} from "../domain/paymentRules";
import type { PlatformData } from "../domain/platformData";
import type { Product } from "../domain/product";
import { valueOrThrow } from "../domain/rule";
import { addSeconds, secondsBetween } from "../lib/dates";
import { randomUuid, seededRandom } from "../lib/random";
import {
  CUSTOMERS,
  PRODUCTS,
  REFERENCE_MOMENT,
  REGISTERED_AT,
  STEPS,
  type ScenarioStep,
} from "./scenario";

export type GeneratorInput = Readonly<{
  seed: number;
  /** The moment that takes the place of the reference moment of the briefing */
  anchor: IsoDateTime;
}>;

/** The same lists as PlatformData, open for changes while the scenario runs. */
type Working = { [List in keyof PlatformData]: PlatformData[List][number][] };

/**
 * D4: the platform as the briefing describes it, built by replaying the
 * scenario through the rules. Every time moves with the anchor, so the data
 * look recent on any day: with the anchor at 16:40, the PIX of #1043, which
 * expires 3 minutes after the reference moment, expires at 16:43.
 */
export function generateDemoData(
  { seed, anchor }: GeneratorInput,
  steps: readonly ScenarioStep[] = STEPS,
): PlatformData {
  const random = seededRandom(seed);
  const shift = secondsBetween(REFERENCE_MOMENT, anchor);
  const moved = (instant: IsoDateTime) => addSeconds(instant, shift);

  function newId<Entity extends string>(prefix = ""): Id<Entity> {
    const id = parseId<Entity>(randomUuid(random, prefix));
    if (id === null) {
      throw new Error("The generator made an id the platform refuses");
    }
    return id;
  }
  const newMovementId = () => newId<"StockMovement">();

  /* The registers, before the first step --------------------------------- */

  const registeredAt = moved(REGISTERED_AT);
  const data: Working = {
    customers: CUSTOMERS.map((customer): Customer => ({
      id: newId(),
      ...customer,
      active: true,
      inUse: false,
      createdAt: registeredAt,
      updatedAt: registeredAt,
      version: 1,
    })),
    products: [],
    balances: [],
    reservations: [],
    marks: [],
    movements: [],
    orders: [],
    payments: [],
    notifications: [],
  };
  for (const item of PRODUCTS) {
    // Field by field: a spread would also copy initialStock into the product.
    const product: Product = {
      id: newId(),
      sku: item.sku,
      name: item.name,
      description: item.description,
      category: item.category,
      priceCents: item.priceCents,
      minimumStock: item.minimumStock,
      active: true,
      inUse: false,
      createdAt: registeredAt,
      updatedAt: registeredAt,
      version: 1,
    };
    data.products.push(product);
    data.balances.push({
      productId: product.id,
      physical: item.initialStock,
      reserved: 0,
      version: 1,
    });
  }

  /* Finding and saving records ------------------------------------------- */

  /** A record the scenario names but that does not exist is a scenario mistake. */
  function find<Item>(
    list: Item[],
    same: (item: Item) => boolean,
    what: string,
  ): Item {
    const found = list.find(same);
    if (found === undefined) {
      throw new Error(`Not found: ${what}`);
    }
    return found;
  }

  /** Puts the new version of a record where the old one was. */
  function replace<Item>(
    list: Item[],
    same: (item: Item) => boolean,
    next: Item,
  ): void {
    list[list.indexOf(find(list, same, "record to replace"))] = next;
  }

  const orderNumbered = (number: number) =>
    find(data.orders, (o) => o.number === number, `order #${number}`);
  const orderWithId = (id: OrderId) =>
    find(data.orders, (o) => o.id === id, `order ${id}`);
  const paymentOf = (order: Order) =>
    find(
      data.payments,
      (p) => p.orderId === order.id,
      `payment of #${order.number}`,
    );
  const reservationOf = (order: Order) =>
    find(
      data.reservations,
      (r) => r.orderId === order.id,
      `reservation of #${order.number}`,
    );
  const productWithSku = (sku: string) =>
    find(data.products, (p) => p.sku === sku, `product ${sku}`);
  const customerNamed = (name: string) =>
    find(data.customers, (c) => c.name === name, `customer ${name}`);

  /** RN17: whatever an order or a movement cites is in use from then on. */
  function markProductUsed(id: ProductId): void {
    const same = (p: Product) => p.id === id;
    replace(data.products, same, {
      ...find(data.products, same, `product ${id}`),
      inUse: true,
    });
  }
  function markCustomerUsed(customer: Customer): void {
    const same = (c: Customer) => c.id === customer.id;
    replace(data.customers, same, { ...customer, inUse: true });
  }

  function saveOrder(order: Order): Order {
    replace(data.orders, (o) => o.id === order.id, order);
    return order;
  }
  function savePayment(payment: Payment): Payment {
    replace(data.payments, (p) => p.id === payment.id, payment);
    return payment;
  }
  function saveReservation(reservation: StockReservation): void {
    const same = (r: StockReservation) => r.orderId === reservation.orderId;
    replace(data.reservations, same, reservation);
  }
  function saveStock(change: StockChange): void {
    for (const balance of change.balances) {
      const same = (b: StockBalance) => b.productId === balance.productId;
      replace(data.balances, same, balance);
    }
    data.movements.push(...change.movements);
  }

  /* What the other areas do when an order changes ------------------------ */
  // In Etapa 7 these steps travel as events between the services; here they
  // run at once, in the order the saga runs them.

  function sendEmail(order: Order, delivered: boolean, at: IsoDateTime): void {
    data.notifications.push(
      valueOrThrow(firstSend(newId(), order, delivered, at)),
    );
  }

  function releaseStock(order: Order, at: IsoDateTime): void {
    const released = valueOrThrow(
      releaseForCancellation({
        orderId: order.id,
        reservation: reservationOf(order),
        marks: data.marks,
        balances: data.balances,
        at,
        newMovementId,
      }),
    );
    if (released.kind === "MARKED") {
      data.marks.push(released.mark);
      return;
    }
    saveStock(released);
    saveReservation(released.reservation);
  }

  /** PaymentApproved, PaymentDeclined and PaymentExpired reaching the order. */
  function afterPayment(payment: Payment, at: IsoDateTime): void {
    const order = orderWithId(payment.orderId);
    if (order.status !== "AWAITING_PAYMENT") {
      return; // A repeated confirmation changes nothing (RN13, RN24).
    }
    if (payment.status === "APPROVED") {
      sendEmail(saveOrder(valueOrThrow(markPaid(order, at))), true, at);
      return;
    }
    const reason = cancellationReasonFor(payment);
    if (reason !== null) {
      const cancelled = saveOrder(
        valueOrThrow(cancelBySystem(order, reason, at)),
      );
      releaseStock(cancelled, at);
      sendEmail(cancelled, true, at);
    }
  }

  /* The steps ------------------------------------------------------------ */

  function run(step: ScenarioStep, at: IsoDateTime): void {
    switch (step.step) {
      case "ORDER": {
        const customer = customerNamed(step.customer);
        const order = valueOrThrow(
          createOrder({
            id: newId(),
            number: step.number,
            customer,
            lines: step.lines.map(([sku, quantity]) => ({
              productId: productWithSku(sku).id,
              quantity,
            })),
            paymentMethod: step.method,
            products: data.products,
            actor: step.by,
            at,
          }),
        );
        markCustomerUsed(customer);
        order.items.forEach((item) => markProductUsed(item.productId));
        data.orders.push(order);
        const reserved = valueOrThrow(
          reserveStock({
            order,
            balances: data.balances,
            marks: data.marks,
            reservation: null,
            at,
            newMovementId,
          }),
        );
        saveStock(reserved);
        data.reservations.push(reserved.reservation);
        saveOrder(valueOrThrow(markStockReserved(order, at)));
        const request = {
          orderId: order.id,
          orderNumber: order.number,
          amountCents: orderTotalCents(order.items),
          method: step.method,
        };
        const id = newId<"Payment">(step.paymentPrefix);
        data.payments.push(
          valueOrThrow(requestPayment({ id, request, existing: null, at })),
        );
        return;
      }
      case "PIX_CHARGE": {
        const payment = paymentOf(orderNumbered(step.number));
        const charge = {
          providerChargeId: `pix_${random.hex(12)}`,
          pixCode: `000201demo${step.number}${random.hex(20)}`,
        };
        savePayment(
          valueOrThrow(
            recordPixCharge(payment, charge, step.responseTimeMs, at),
          ),
        );
        return;
      }
      case "CARD_ANSWER": {
        const payment = paymentOf(orderNumbered(step.number));
        const answer = step.approved
          ? {
              approved: true as const,
              providerChargeId: `card_${random.hex(12)}`,
              cardLastDigits: String(random.int(0, 9999)).padStart(4, "0"),
            }
          : { approved: false as const };
        const answered = savePayment(
          valueOrThrow(
            recordCardAnswer(payment, answer, step.responseTimeMs, at),
          ),
        );
        afterPayment(answered, at);
        return;
      }
      case "PROVIDER_FAILURE": {
        const payment = paymentOf(orderNumbered(step.number));
        const next =
          step.nextAttemptAt === null ? null : moved(step.nextAttemptAt);
        savePayment(
          valueOrThrow(recordProviderFailure(payment, step.outcome, next, at)),
        );
        return;
      }
      case "PIX_PAID": {
        const payment = paymentOf(orderNumbered(step.number));
        const confirmation = {
          providerTransactionId: step.transaction,
          result: "APPROVED" as const,
        };
        const received = savePayment(
          valueOrThrow(receiveConfirmation(payment, confirmation, at)),
        );
        afterPayment(received, at);
        return;
      }
      case "PIX_EXPIRY": {
        const payment = paymentOf(orderNumbered(step.number));
        const expired = savePayment(valueOrThrow(expirePix(payment, null, at)));
        afterPayment(expired, at);
        return;
      }
      case "PICKING": {
        const order = orderNumbered(step.number);
        saveOrder(valueOrThrow(startPicking(order, step.by, at)));
        return;
      }
      case "SHIPPING": {
        const order = orderNumbered(step.number);
        const shipped = saveOrder(
          valueOrThrow(markShipped(order, step.by, step.trackingCode, at)),
        );
        const deducted = valueOrThrow(
          deductReservation(
            reservationOf(order),
            data.balances,
            at,
            newMovementId,
          ),
        );
        saveStock(deducted);
        saveReservation(deducted.reservation);
        sendEmail(shipped, step.emailDelivered, at);
        return;
      }
      case "DELIVERY": {
        const order = orderNumbered(step.number);
        const delivered = valueOrThrow(confirmDelivery(order, step.by, at));
        sendEmail(saveOrder(delivered), true, at);
        return;
      }
      case "CANCELLATION": {
        const open = orderNumbered(step.number);
        let order = saveOrder(
          valueOrThrow(cancelByUser(open, step.by, step.note, at)),
        );
        const payment = savePayment(
          valueOrThrow(cancelPayment(paymentOf(order), null, at)),
        );
        if (payment.status === "REFUNDED") {
          const { amountCents, refund } = payment;
          order = saveOrder(
            valueOrThrow(recordRefund(order, amountCents, refund.late, at)),
          );
        }
        releaseStock(order, at);
        sendEmail(order, true, at);
        return;
      }
      case "EMAIL_RETRY": {
        const order = orderNumbered(step.number);
        const email = find(
          data.notifications,
          (n) => n.orderId === order.id && n.kind === step.email,
          `${step.email} e-mail of #${order.number}`,
        );
        const retried = valueOrThrow(retrySend(email, step.delivered, at));
        replace(data.notifications, (n) => n.id === email.id, retried);
        return;
      }
      case "ADJUSTMENT": {
        const product = productWithSku(step.sku);
        const balance = find(
          data.balances,
          (b) => b.productId === product.id,
          `balance of ${step.sku}`,
        );
        const adjusted = valueOrThrow(
          adjustStock({
            balance,
            adjustment: step.adjustment,
            quantity: step.quantity,
            reason: step.reason,
            actor: step.by,
            at,
            newMovementId,
          }),
        );
        markProductUsed(product.id);
        saveStock({
          balances: [adjusted.balance],
          movements: [adjusted.movement],
        });
        return;
      }
      // The rules of the registers come in Etapa 8; until then the generator
      // makes the same change they will make.
      case "CUSTOMER_DEACTIVATED": {
        const customer = customerNamed(step.customer);
        replace(data.customers, (c) => c.id === customer.id, {
          ...customer,
          active: false,
          updatedAt: at,
          version: customer.version + 1,
        });
        return;
      }
      case "PRODUCT_DEACTIVATED": {
        const product = productWithSku(step.sku);
        replace(data.products, (p) => p.id === product.id, {
          ...product,
          active: false,
          updatedAt: at,
          version: product.version + 1,
        });
        return;
      }
      default: {
        // Reached only if a kind of step has no case above: the compiler
        // refuses to assign it to never.
        const unknown: never = step;
        throw new Error(`Unknown step: ${JSON.stringify(unknown)}`);
      }
    }
  }

  let previous: ScenarioStep | null = null;
  for (const step of steps) {
    if (previous !== null && secondsBetween(previous.at, step.at) < 0) {
      throw new Error(`Step ${step.step} at ${step.at} goes back in time`);
    }
    try {
      run(step, moved(step.at));
    } catch (error) {
      // The message says which step of the scenario failed, and why.
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Step ${step.step} at ${step.at}: ${reason}`, {
        cause: error,
      });
    }
    previous = step;
  }
  // The rules keep what they receive, so the data still hold objects of the
  // scenario (addresses, actors, adjustments). A copy shares none of them:
  // whoever changes the data cannot change the next restore.
  return structuredClone(data);
}
