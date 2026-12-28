package br.com.pedimova.inventory.infrastructure.messaging;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.SecurityTestConfiguration;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * RabbitMQ is not there when the service starts: it starts anyway, is ready, and answers
 * the balances it has.
 */
@SpringBootTest(properties = "spring.rabbitmq.listener.simple.auto-startup=true")
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class WithoutRabbitTests {

	@DynamicPropertySource
	static void nobodyThere(DynamicPropertyRegistry registry) throws IOException {
		try (ServerSocket free = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
			int port = free.getLocalPort();
			registry.add("spring.rabbitmq.port", () -> port);
		}
	}

	@Autowired
	private MockMvcTester mvc;

	@Test
	void stillAnswersTheBalances() {
		assertThat(this.mvc.get().uri("/actuator/health/readiness")).hasStatusOk();
		assertThat(this.mvc.get().uri("/stock/balances")).hasStatusOk();
	}

}
