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
 */
@ConfigurationProperties("pedimova.security")
public record SecurityProperties(List<String> allowedOrigins, boolean requireHttps) {

	public SecurityProperties {
		allowedOrigins = (allowedOrigins != null) ? List.copyOf(allowedOrigins) : List.of();
		for (String origin : allowedOrigins) {
			checkOrigin(origin, requireHttps);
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
