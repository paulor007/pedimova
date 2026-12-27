import type { OrderId } from "./ids";
import { availableQuantity } from "./inventoryRules";
import { canTransition, orderTotalCents } from "./orderRules";
import type { PlatformData } from "./platformData";

/** The keys that appear more than once, each named once. */
function repeated<Key extends string>(keys: readonly Key[]): Key[] {
  const seen = new Set<Key>();
  const twice = new Set<Key>();
  for (const key of keys) {
    (seen.has(key) ? twice : seen).add(key);
  }
  return [...twice];
}

/**
 * Facts that hold for the platform data at every moment, whatever the order
 * in which the areas did their work. Agreements between areas that hold only
 * after every event has arrived (an approved payment and a paid order, say)
 * are not here: while the saga runs, they may be apart for a moment.
 *
 * Returns what is wrong; an empty list means the data are coherent.
 */
export function checkInvariants(data: PlatformData): readonly string[] {
  const problems: string[] = [];
  const report = (problem: string) => {
    problems.push(problem);
  };

  /* Ids and natural keys never repeat ------------------------------------ */

  const lists = {
    customers: data.customers,
    products: data.products,
    orders: data.orders,
    payments: data.payments,
    movements: data.movements,
    notifications: data.notifications,
  };
  for (const [name, list] of Object.entries(lists)) {
    for (const id of repeated(list.map((record) => record.id))) {
      report(`${name}: id ${id} repeats`);
    }
  }
  for (const number of repeated(data.orders.map((o) => String(o.number)))) {
    report(`orders: #${number} repeats`);
  }
  for (const sku of repeated(data.products.map((p) => p.sku))) {
    report(`products: ${sku} repeats`);
  }

  const customerIds = new Set(data.customers.map((c) => c.id));
  const productIds = new Set(data.products.map((p) => p.id));
  const orders = new Map(data.orders.map((o) => [o.id, o]));
  /** How messages name an order: its number, when it exists. */
  const orderName = (id: OrderId) => {
    const order = orders.get(id);
    return order === undefined ? `order ${id}` : `#${order.number}`;
  };

  /* What orders and movements cite is in use (RN17) ---------------------- */

  const cited = {
    customers: new Set(data.orders.map((o) => o.customer.id)),
    products: new Set([
      ...data.orders.flatMap((o) => o.items.map((item) => item.productId)),
      ...data.movements.map((m) => m.productId),
    ]),
  };
  for (const customer of data.customers) {
    if (!customer.inUse && cited.customers.has(customer.id)) {
      report(`customer ${customer.id}: cited, but not in use`);
    }
  }
  for (const product of data.products) {
    if (!product.inUse && cited.products.has(product.id)) {
      report(`${product.sku}: cited, but not in use`);
    }
  }

  /* Stock ---------------------------------------------------------------- */

  for (const product of data.products) {
    const balances = data.balances.filter((b) => b.productId === product.id);
    if (balances.length !== 1) {
      report(`${product.sku}: ${balances.length} stock balances`);
      continue;
    }
    const [balance] = balances;
    const { physical, reserved } = balance;
    if (
      !Number.isInteger(physical) ||
      !Number.isInteger(reserved) ||
      reserved < 0 ||
      reserved > physical
    ) {
      report(`${product.sku}: physical ${physical}, reserved ${reserved}`);
    }
    // The reserved units are exactly the ones the active reservations hold.
    const held = data.reservations
      .filter((r) => r.status === "ACTIVE")
      .flatMap((r) => r.items)
      .filter((item) => item.productId === product.id)
      .reduce((sum, item) => sum + item.quantity, 0);
    if (reserved !== held) {
      report(`${product.sku}: reserved ${reserved}, reservations hold ${held}`);
    }
    // Each movement records what was available right after it.
    const last = data.movements
      .filter((m) => m.productId === product.id)
      .at(-1);
    if (
      last !== undefined &&
      last.availableAfter !== availableQuantity(balance)
    ) {
      report(
        `${product.sku}: last movement left ${last.availableAfter}, ` +
          `available is ${availableQuantity(balance)}`,
      );
    }
  }
  for (const balance of data.balances) {
    if (!productIds.has(balance.productId)) {
      report(`stock balance of unknown product ${balance.productId}`);
    }
  }
  for (const movement of data.movements) {
    if (!productIds.has(movement.productId)) {
      report(`movement ${movement.id}: unknown product`);
    }
    if (movement.kind !== "ADJUSTMENT") {
      const order = orders.get(movement.orderId);
      if (order?.number !== movement.orderNumber) {
        report(`movement ${movement.id}: no order #${movement.orderNumber}`);
      }
    }
  }

  /* Orders --------------------------------------------------------------- */

  for (const order of data.orders) {
    if (!customerIds.has(order.customer.id)) {
      report(`#${order.number}: unknown customer`);
    }
    for (const item of order.items) {
      if (!productIds.has(item.productId)) {
        report(`#${order.number}: unknown product ${item.sku}`);
      }
    }
    // The timeline tells the story that leads to the status.
    const statuses = order.timeline.flatMap((entry) =>
      entry.kind === "STATUS_CHANGED" ? [entry.status] : [],
    );
    const story = statuses.every((status, i) =>
      i === 0 ? status === "PENDING" : canTransition(statuses[i - 1], status),
    );
    if (!story || statuses.at(-1) !== order.status) {
      report(`#${order.number}: the timeline does not lead to ${order.status}`);
    }
  }

  /* Reservations and cancellation marks ---------------------------------- */

  for (const orderId of repeated(data.reservations.map((r) => r.orderId))) {
    report(`${orderName(orderId)}: more than one reservation`);
  }
  for (const reservation of data.reservations) {
    const order = orders.get(reservation.orderId);
    if (order === undefined || order.number !== reservation.orderNumber) {
      report(`reservation of #${reservation.orderNumber}: no such order`);
      continue;
    }
    const sameItems =
      reservation.items.length === order.items.length &&
      reservation.items.every(
        (item, i) =>
          item.productId === order.items[i].productId &&
          item.quantity === order.items[i].quantity,
      );
    if (!sameItems) {
      report(`#${order.number}: the reservation holds other items`);
    }
    // A mark means the cancellation came first: no reservation may follow.
    if (data.marks.some((mark) => mark.orderId === order.id)) {
      report(`#${order.number}: reserved after its cancellation mark`);
    }
  }
  for (const orderId of repeated(data.marks.map((m) => m.orderId))) {
    report(`${orderName(orderId)}: more than one cancellation mark`);
  }
  for (const mark of data.marks) {
    if (!orders.has(mark.orderId)) {
      report(`cancellation mark of unknown order ${mark.orderId}`);
    }
  }

  /* Payments and e-mails ------------------------------------------------- */

  for (const orderId of repeated(data.payments.map((p) => p.orderId))) {
    report(`${orderName(orderId)}: more than one payment (RN19)`);
  }
  for (const payment of data.payments) {
    const order = orders.get(payment.orderId);
    if (order === undefined) {
      report(`payment ${payment.id}: unknown order`);
      continue;
    }
    if (
      payment.orderNumber !== order.number ||
      payment.method !== order.paymentMethod ||
      payment.amountCents !== orderTotalCents(order.items)
    ) {
      report(`#${order.number}: the payment does not match the order`);
    }
  }
  const emails = data.notifications.map(
    (n) => `${orderName(n.orderId)} ${n.kind}`,
  );
  for (const email of repeated(emails)) {
    report(`${email}: e-mail sent twice`);
  }
  for (const notification of data.notifications) {
    if (!orders.has(notification.orderId)) {
      report(`e-mail ${notification.id}: unknown order`);
    }
  }

  return problems;
}
