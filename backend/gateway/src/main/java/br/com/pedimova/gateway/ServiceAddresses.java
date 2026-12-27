package br.com.pedimova.gateway;

import java.net.URI;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where each service answers, under pedimova.services.
 *
 * @param masterdata the service of products and customers, as in http://127.0.0.1:8081
 */
@ConfigurationProperties("pedimova.services")
record ServiceAddresses(URI masterdata) {

	ServiceAddresses {
		if (masterdata == null || masterdata.getHost() == null) {
			throw new IllegalArgumentException("pedimova.services.masterdata must be the address of the service");
		}
	}

}
