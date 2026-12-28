package br.com.pedimova.order.core.web;

/**
 * The headers this API adds to those of HTTP.
 */
public final class ApiHeaders {

	/**
	 * A UUID the client makes for each new order and repeats when it asks again for the
	 * same one, so that an answer lost on the way never becomes a second order (RN12).
	 */
	public static final String IDEMPOTENCY_KEY = "Idempotency-Key";

	private ApiHeaders() {
	}

}
