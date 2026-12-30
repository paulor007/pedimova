package br.com.pedimova.masterdata.core.security;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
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
 * has to come in HTTPS.
 */
@SpringBootTest(properties = {
		"spring.security.oauth2.resourceserver.jwt.issuer-uri=https://auth.pedimova.test/realms/pedimova",
		"spring.security.oauth2.resourceserver.jwt.jwk-set-uri=http://keycloak:8080/realms/pedimova/protocol/openid-connect/certs",
		"pedimova.security.private-hosts=keycloak" })
@ActiveProfiles("production")
@AutoConfigureMockMvc
@Import(PostgresTestConfiguration.class)
class ProductionPrivateNetworkTests {

	@Autowired
	private MockMvcTester mvc;

	@Test
	void saysHowItIsToTheProgramsOfTheNetwork() {
		assertThat(this.mvc.get().uri("http://masterdata-service/actuator/health/readiness")).hasStatusOk();
	}

	// It asks for the token of a service, instead of sending the call elsewhere.
	@Test
	void letsTheOtherServicesIn() {
		assertThat(this.mvc.put()
			.uri("http://masterdata-service/internal/products/0197f3c2-0000-7000-8000-000000000001/use"))
			.hasStatus(HttpStatus.UNAUTHORIZED);
	}

	@Test
	void stillSendsTheCallOfAPersonToHttps() {
		assertThat(this.mvc.get().uri("http://api.pedimova.test/products")).hasStatus(HttpStatus.FOUND)
			.hasHeader(HttpHeaders.LOCATION, "https://api.pedimova.test/products");
	}

}
