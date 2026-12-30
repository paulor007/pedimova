package br.com.pedimova.notification.core.security;

import java.net.URI;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings of the protection of the API, under pedimova.security.
 *
 * @param allowedOrigins the origins, such as https://app.example.com, whose pages may
 * call the API from the browser (CORS); none by default, since the screens reach the API
 * through the address they were served from
 * @param requireHttps true in production: the issuer, the keys and the origins must use
 * HTTPS, and a request in plain HTTP is sent to HTTPS
 * @param privateHosts with requireHttps, the programs that this one calls inside the
 * private network of the platform, where TLS has already ended (ADR 0037): names such as
 * keycloak, which only that network knows; none by default, and never the issuer nor an
 * origin
 */
@ConfigurationProperties("pedimova.security")
public record SecurityProperties(List<String> allowedOrigins, boolean requireHttps, List<String> privateHosts) {

	public SecurityProperties {
		allowedOrigins = (allowedOrigins != null) ? List.copyOf(allowedOrigins) : List.of();
		for (String origin : allowedOrigins) {
			checkOrigin(origin, requireHttps);
		}
		privateHosts = (privateHosts != null) ? List.copyOf(privateHosts) : List.of();
		for (String host : privateHosts) {
			// A name with a dot, or an address, may be of a machine outside.
			if (!host.matches("[a-z][a-z0-9-]*")) {
				throw new IllegalArgumentException(
						"pedimova.security.private-hosts: not a name of the network: " + host);
			}
		}
	}

	// An origin is a scheme, a host and maybe a port: no wildcard, no path.
	private static void checkOrigin(String origin, boolean requireHttps) {
		URI uri;
		try {
			uri = URI.create(origin);
		}
		catch (IllegalArgumentException ex) {
			throw new IllegalArgumentException("pedimova.security.allowed-origins: not an origin: " + origin, ex);
		}
		boolean web = "https".equals(uri.getScheme()) || "http".equals(uri.getScheme());
		boolean bare = uri.getHost() != null && (uri.getRawPath() == null || uri.getRawPath().isEmpty())
				&& uri.getRawQuery() == null && uri.getRawFragment() == null && uri.getRawUserInfo() == null;
		if (!web || !bare) {
			throw new IllegalArgumentException(
					"pedimova.security.allowed-origins: use scheme://host[:port], without * or a path: " + origin);
		}
		if (requireHttps && !"https".equals(uri.getScheme())) {
			throw new IllegalArgumentException("pedimova.security.allowed-origins: HTTPS is required: " + origin);
		}
	}

}
