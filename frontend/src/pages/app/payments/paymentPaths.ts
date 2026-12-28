import type { PaymentId } from "../../../domain/ids";

export const PAYMENTS_PATH = "/app/pagamentos";

/** T13 of a payment. */
export const paymentPath = (id: PaymentId) => `${PAYMENTS_PATH}/${id}`;
