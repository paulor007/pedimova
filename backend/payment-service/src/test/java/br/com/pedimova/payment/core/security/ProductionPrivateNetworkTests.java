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
 * The production profile inside the private network of compose.production.yaml (ADR 0037):
 * the programs of the network call one another in plain HTTP, and what a person calls still
 * has to come in HTTPS. The profile leaves the service without the secrets of development,
 * and it does not start until someone gives it others.
 */
@SpringBootTest(properties = {
		"spring.security.oauth2.resourceserver.jwt.issuer-uri=https://auth.pedimova.test/realms/pedimova",
		"spring.security.oauth2.resourceserver.jwt.jwk-set-uri=http://keycloak:8080/realms/pedimova/protocol/openid-connect/certs",
		"pedimova.provider.address=http://payment-provider:8085",
		"pedimova.security.private-hosts=keycloak,payment-provider", "pedimova.provider.api-key=a-key-of-production",
		"pedimova.provider.webhook-secret=a-secret-of-production" })
@ActiveProfiles("production")
@AutoConfigureMockMvc
@Import(PostgresTestConfiguration.class)
class ProductionPrivateNetworkTests {

	@Autowired
	private MockMvcTester mvc;

	@Test
	void saysHowItIsToTheProgramsOfTheNetwork() {
		assertThat(this.mvc.get().uri("http://payment-service/actuator/health/readiness")).hasStatusOk();
	}

	// It asks for the signature of the provider, instead of sending the call elsewhere.
	@Test
	void letsTheProviderIn() {
		assertThat(this.mvc.post().uri("http://payment-service/webhooks/provider")).hasStatus4xxClientError();
	}

	@Test
	void stillSendsTheCallOfAPersonToHttps() {
		assertThat(this.mvc.get().uri("http://api.pedimova.test/payments")).hasStatus(HttpStatus.FOUND)
			.hasHeader(HttpHeaders.LOCATION, "https://api.pedimova.test/payments");
	}

}
