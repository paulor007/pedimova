package br.com.pedimova.gateway;

import java.net.URI;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where each service answers, under pedimova.services.
 *
 * @param masterdata the service of products and customers, as in http://127.0.0.1:8081
 * @param inventory the service of the stock, as in http://127.0.0.1:8082
 * @param orders the service of the orders, as in http://127.0.0.1:8083
 */
@ConfigurationProperties("pedimova.services")
record ServiceAddresses(URI masterdata, URI inventory, URI orders) {

	ServiceAddresses {
		check("masterdata", masterdata);
		check("inventory", inventory);
		check("orders", orders);
	}

	private static void check(String service, URI address) {
		if (address == null || address.getHost() == null) {
			throw new IllegalArgumentException("pedimova.services." + service + " must be the address of the service");
		}
	}

}
