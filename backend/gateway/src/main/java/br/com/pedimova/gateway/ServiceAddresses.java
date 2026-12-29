package br.com.pedimova.gateway;

import java.net.URI;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where each service answers, under pedimova.services.
 *
 * @param masterdata the service of products and customers, as in http://127.0.0.1:8081
 * @param inventory the service of the stock, as in http://127.0.0.1:8082
 * @param orders the service of the orders, as in http://127.0.0.1:8083
 * @param payments the service of the payments, as in http://127.0.0.1:8084
 * @param notifications the service of the e-mails to the customers, as in
 * http://127.0.0.1:8086
 * @param ops the service of the trail of the events, as in http://127.0.0.1:8087
 * @param provider the simulated payment provider, as in http://127.0.0.1:8085
 */
@ConfigurationProperties("pedimova.services")
record ServiceAddresses(URI masterdata, URI inventory, URI orders, URI payments, URI notifications, URI ops,
		URI provider) {

	ServiceAddresses {
		check("masterdata", masterdata);
		check("inventory", inventory);
		check("orders", orders);
		check("payments", payments);
		check("notifications", notifications);
		check("ops", ops);
		check("provider", provider);
	}

	private static void check(String service, URI address) {
		if (address == null || address.getHost() == null) {
			throw new IllegalArgumentException("pedimova.services." + service + " must be the address of the service");
		}
	}

}
