package br.com.pedimova.payment.core.security;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.pedimova.payment.PostgresTestConfiguration;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/*
 * The production profile: the identity provider over HTTPS, a request in
 * plain HTTP sent to HTTPS, HSTS on the answers. TLS ends at the proxy in
 * front of the service, which says so in X-Forwarded-Proto. The provider of
 * this test never answers; no request here gets as far as checking a token.
 */
@SpringBootTest(properties = {
		"spring.security.oauth2.resourceserver.jwt.issuer-uri=https://auth.pedimova.test/realms/pedimova",
		"spring.security.oauth2.resourceserver.jwt.jwk-set-uri=https://auth.pedimova.test/realms/pedimova/protocol/openid-connect/certs",
		"pedimova.provider.address=https://provider.pedimova.test",
		"pedimova.security.allowed-origins=https://app.pedimova.test", "pedimova.provider.api-key=a-key-of-production",
		"pedimova.provider.webhook-secret=a-secret-of-production" })
@ActiveProfiles("production")
@AutoConfigureMockMvc
@Import(PostgresTestConfiguration.class)
class ProductionHttpsTests {

	@Autowired
	private MockMvcTester mvc;

	@Test
	void sendsARequestInPlainHttpToHttps() {
		assertThat(this.mvc.get().uri("http://api.pedimova.test/payments")).hasStatus(HttpStatus.FOUND)
			.hasHeader(HttpHeaders.LOCATION, "https://api.pedimova.test/payments");
	}

	@Test
	void takesTheWordOfTheProxyThatTheRequestCameInHttps() {
		assertThat(this.mvc.get().uri("http://api.pedimova.test/payments").header("X-Forwarded-Proto", "https"))
			.hasStatus(HttpStatus.UNAUTHORIZED)
			.containsHeader("Strict-Transport-Security");
	}

	// The gateway takes the /api off the path and says so: an address the
	// service writes has to put it back, or it leads nowhere.
	@Test
	void writesAddressesAsTheGatewayOpensThem() {
		assertThat(this.mvc.get()
			.uri("http://service.internal:8084/payments")
			.header("X-Forwarded-Host", "api.pedimova.test")
			.header("X-Forwarded-Prefix", "/api")).hasStatus3xxRedirection()
			.hasHeader(HttpHeaders.LOCATION, "https://api.pedimova.test/api/payments");
	}

	@Test
	void answersHttpsWithHsts() {
		assertThat(this.mvc.get().uri("https://api.pedimova.test/actuator/health")).hasStatusOk()
			.hasHeader("Strict-Transport-Security", "max-age=31536000 ; includeSubDomains");
	}

}
