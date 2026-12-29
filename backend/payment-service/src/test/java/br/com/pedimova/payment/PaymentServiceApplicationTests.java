package br.com.pedimova.payment;

import java.util.Map;

import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.health.actuate.endpoint.HealthEndpointGroups;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The whole application starts, as it does in production, with a database of its own.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class PaymentServiceApplicationTests {

	@Autowired
	private MockMvcTester mvc;

	// Compose sends calls to the gateway only once the service is ready, and it
	// is not while the database is out of reach.
	@Test
	void isReadyOnlyWithItsDatabase(@Autowired HealthEndpointGroups groups) {
		assertThat(groups.get("readiness").isMember("db")).isTrue();
		assertThat(this.mvc.get().uri("/actuator/health/readiness")).hasStatusOk();
	}

	@Test
	void answersOnlyThisMachineUnlessToldOtherwise(@Value("${server.address}") String address) {
		assertThat(address).isEqualTo("127.0.0.1");
	}

	// The ops service reads it here (ADR 0034), without a token; the rest of the health
	// keeps its details to itself.
	@Test
	void showsHowItsCircuitIs() {
		assertThat(this.mvc.get().uri("/actuator/health/circuits")).hasStatusOk()
			.bodyJson()
			.extractingPath("$.components.circuitBreakers.details.circuits")
			.asArray()
			.containsExactly(Map.of("destination", "payment-provider", "state", "CLOSED", "calls", 0, "failures", 0));
		assertThat(this.mvc.get().uri("/actuator/health")).hasStatusOk()
			.bodyText()
			.doesNotContain("details", "destination");
	}

}
