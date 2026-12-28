import type { CustomerId } from "../../../domain/ids";

export const ORDERS_PATH = "/app/pedidos";
export const NEW_ORDER_PATH = `${ORDERS_PATH}/novo`;

/** T06 of an order, by the number people use (RN05). */
export const orderPath = (number: number) => `${ORDERS_PATH}/${number}`;

/** T04 with the orders of one customer only. */
export const customerOrdersPath = (customer: CustomerId) =>
  `${ORDERS_PATH}?cliente=${customer}`;
