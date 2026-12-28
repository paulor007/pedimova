package br.com.pedimova.payment.infrastructure.provider;

import java.net.URI;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The payment provider, under pedimova.provider.
 *
 * @param address where it answers, as in http://127.0.0.1:8085
 * @param apiKey what this service is known by there
 */
@ConfigurationProperties("pedimova.provider")
record ProviderProperties(URI address, String apiKey) {

	ProviderProperties {
		if (address == null || address.getHost() == null) {
			throw new IllegalArgumentException("pedimova.provider.address must be the address of the provider");
		}
		if (apiKey == null || apiKey.isBlank()) {
			throw new IllegalArgumentException("pedimova.provider.api-key is required");
		}
	}

}
