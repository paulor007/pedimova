package br.com.pedimova.inventory.infrastructure.masterdata;

import java.net.URI;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The masterdata service, under pedimova.masterdata.
 *
 * @param address where it answers, as in http://127.0.0.1:8081: this service calls it
 * directly, because the gateway does not open the routes between services
 */
@ConfigurationProperties("pedimova.masterdata")
record MasterdataProperties(URI address) {

	MasterdataProperties {
		if (address == null || address.getHost() == null) {
			throw new IllegalArgumentException("pedimova.masterdata.address must be the address of the service");
		}
	}

}
