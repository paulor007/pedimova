import type { CustomerId } from "../../../domain/ids";
import type { OrderStatus } from "../../../domain/orderStatus";

export const ORDERS_PATH = "/app/pedidos";
export const NEW_ORDER_PATH = `${ORDERS_PATH}/novo`;

/** T06 of an order, by the number people use (RN05). */
export const orderPath = (number: number) => `${ORDERS_PATH}/${number}`;

/** Without the orders of the lab, which are in no number of the screens. */
const COUNTED = "origem=comum";

/** T04 with the orders in one situation, created from a day on. */
export const ordersInStatusPath = (status: OrderStatus, from: string) =>
  `${ORDERS_PATH}?situacao=${status}&de=${from}&${COUNTED}`;

/** T04 with the orders of one customer only. */
export const customerOrdersPath = (customer: CustomerId) =>
  `${ORDERS_PATH}?cliente=${customer}&${COUNTED}`;
