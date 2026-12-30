package br.com.pedimova.ops.core.security;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.pedimova.ops.PostgresTestConfiguration;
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
		assertThat(this.mvc.get().uri("http://ops-service/actuator/health/readiness")).hasStatusOk();
	}

	// No session has this code, and the answer says so.
	@Test
	void letsTheProgramsOfTheLabIn() {
		assertThat(this.mvc.get().uri("http://ops-service/lab/faults/0000000000"))
			.satisfies((result) -> assertThat(result.getResponse().getStatus()).isNotEqualTo(302));
	}

	@Test
	void stillSendsTheCallOfAPersonToHttps() {
		assertThat(this.mvc.get().uri("http://api.pedimova.test/ops/events")).hasStatus(HttpStatus.FOUND)
			.hasHeader(HttpHeaders.LOCATION, "https://api.pedimova.test/ops/events");
	}

}
