package br.com.pedimova.notification;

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
class NotificationServiceApplicationTests {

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

}
