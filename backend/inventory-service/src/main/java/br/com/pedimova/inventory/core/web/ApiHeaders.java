package br.com.pedimova.inventory.core.web;

/**
 * The headers this API adds to those of HTTP.
 */
public final class ApiHeaders {

	/**
	 * A UUID the client makes for each adjustment and repeats when it asks again for the
	 * same one, so that an answer lost on the way never becomes a second movement.
	 */
	public static final String IDEMPOTENCY_KEY = "Idempotency-Key";

	private ApiHeaders() {
	}

}
