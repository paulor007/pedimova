package br.com.pedimova.order.domain.model;

/**
 * Why an order was cancelled. All but the last come from the platform itself; a person
 * always writes a reason of their own beside it (RF16).
 */
public enum CancellationReason {

	INSUFFICIENT_STOCK, PAYMENT_DECLINED, PAYMENT_EXPIRED, PROVIDER_UNAVAILABLE, USER_REQUEST

}
