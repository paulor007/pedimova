package br.com.pedimova.notification.core.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.assertj.core.api.Assertions.assertThatNoException;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/*
 * The settings refuse what would open the API more than meant: an origin with
 * a wildcard or a path, plain HTTP where HTTPS is required.
 */
class SecuritySettingsTests {

	@ParameterizedTest
	@ValueSource(
			strings = { "*", "https://*.pedimova.test", "https://app.pedimova.test/", "https://app.pedimova.test/x",
					"app.pedimova.test", "file:///etc", "https://user@app.pedimova.test", "null" })
	void refusesAnOriginThatIsNotOne(String origin) {
		assertThatIllegalArgumentException().isThrownBy(() -> new SecurityProperties(List.of(origin), false));
	}

	@Test
	void takesOriginsWithAPort() {
		SecurityProperties properties = new SecurityProperties(
				List.of("http://localhost:4173", "https://app.pedimova.test"), false);

		assertThat(properties.allowedOrigins()).containsExactly("http://localhost:4173", "https://app.pedimova.test");
		assertThat(new SecurityProperties(null, false).allowedOrigins()).isEmpty();
	}

	@Test
	void refusesAnOriginInPlainHttpWhereHttpsIsRequired() {
		assertThatIllegalArgumentException()
			.isThrownBy(() -> new SecurityProperties(List.of("http://app.pedimova.test"), true))
			.withMessageContaining("HTTPS is required");
		assertThatNoException().isThrownBy(() -> new SecurityProperties(List.of("https://app.pedimova.test"), true));
	}

	@Test
	void refusesAnIdentityProviderInPlainHttpWhereHttpsIsRequired() {
		assertThatIllegalStateException()
			.isThrownBy(() -> SecurityConfiguration.requireHttps("issuer-uri", "http://auth.pedimova.test/realms/p"))
			.withMessageContaining("must use HTTPS");
		assertThatIllegalStateException().isThrownBy(() -> SecurityConfiguration.requireHttps("jwk-set-uri", ""));
		assertThatNoException()
			.isThrownBy(() -> SecurityConfiguration.requireHttps("issuer-uri", "https://auth.pedimova.test/realms/p"));
	}

}
