/*
 * Internal identifiers (RN05). Every record has a UUID that never changes;
 * people see readable keys instead: the order number, the SKU, the document.
 */

declare const entity: unique symbol;

/**
 * A UUID that remembers which entity it identifies. At run time it is plain
 * text; for the compiler, a product id never passes for a customer id.
 */
export type Id<Entity extends string> = string & {
  readonly [entity]: Entity;
};

export type CustomerId = Id<"Customer">;
export type ProductId = Id<"Product">;
export type OrderId = Id<"Order">;
export type PaymentId = Id<"Payment">;
export type StockMovementId = Id<"StockMovement">;
export type NotificationId = Id<"Notification">;
export type EventId = Id<"Event">;

// Any UUID version is accepted: the backend may choose v4 or v7.
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Reads an id that comes from outside the code, such as the address bar.
 * Returns it in lowercase, the canonical form, so equal ids compare equal;
 * returns null when the text is not a UUID, so the screen can say "not found".
 */
export function parseId<Entity extends string>(
  value: string,
): Id<Entity> | null {
  const canonical = value.toLowerCase();
  return UUID_PATTERN.test(canonical) ? (canonical as Id<Entity>) : null;
}
