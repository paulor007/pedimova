package br.com.pedimova.provider;

import java.net.URI;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings of the provider, under pedimova.provider.
 *
 * @param apiKey what who charges sends in the Authorization header
 * @param webhook where the confirmations go
 */
@ConfigurationProperties("pedimova.provider")
record ProviderProperties(String apiKey, Webhook webhook) {

	ProviderProperties {
		if (apiKey == null || apiKey.isBlank()) {
			throw new IllegalArgumentException("pedimova.provider.api-key is required");
		}
		if (webhook == null || webhook.address() == null || webhook.secret() == null || webhook.secret().isBlank()) {
			throw new IllegalArgumentException("pedimova.provider.webhook needs an address and a secret");
		}
	}

	/**
	 * The address of who charges, and the secret both sides know.
	 */
	record Webhook(URI address, String secret) {

	}

}
