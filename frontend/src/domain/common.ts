import type { UserProfile } from "./userProfile";

/**
 * The five categories of status labels (visual briefing, section 8). A
 * category always looks the same, on any screen.
 */
export type StatusTone = "neutral" | "warning" | "success" | "info" | "danger";

/**
 * Date and time as JSON carries it: ISO 8601 with the offset, such as
 * "2026-10-19T14:30:00-03:00". It is formatted only on screen.
 */
export type IsoDateTime = string;

/** A list with at least one element, such as the items of an order (RN01). */
export type NonEmptyArray<T> = readonly [T, ...T[]];

/** Parts of the platform that act on their own, named as people see them. */
export type SystemArea = "ORDERS" | "INVENTORY" | "PAYMENTS" | "NOTIFICATIONS";

export const SYSTEM_AREA: Record<SystemArea, { label: string }> = {
  ORDERS: { label: "Pedidos" },
  INVENTORY: { label: "Estoque" },
  PAYMENTS: { label: "Pagamentos" },
  NOTIFICATIONS: { label: "Notificações" },
};

/** A person working in the platform. */
export type UserActor = Readonly<{
  kind: "USER";
  name: string;
  profile: UserProfile;
}>;

/** An automatic step, such as the stock reserving the items. */
export type SystemActor = Readonly<{
  kind: "SYSTEM";
  area: SystemArea;
}>;

/** Who did something recorded in a history: a person or the platform (RN16). */
export type Actor = UserActor | SystemActor;
