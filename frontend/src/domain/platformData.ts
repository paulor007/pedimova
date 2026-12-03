import type { Customer } from "./customer";
import type {
  CancellationMark,
  StockBalance,
  StockMovement,
  StockReservation,
} from "./inventory";
import type { Notification } from "./notification";
import type { Order } from "./order";
import type { Payment } from "./payment";
import type { Product } from "./product";

/**
 * Every record of the platform at one moment: what the generator creates
 * and, from activity 6.5, what the storage keeps. Each list keeps the order
 * in which its records were created, which also orders records written in
 * the same second.
 */
export type PlatformData = Readonly<{
  customers: readonly Customer[];
  products: readonly Product[];
  balances: readonly StockBalance[];
  reservations: readonly StockReservation[];
  marks: readonly CancellationMark[];
  movements: readonly StockMovement[];
  orders: readonly Order[];
  payments: readonly Payment[];
  notifications: readonly Notification[];
}>;
