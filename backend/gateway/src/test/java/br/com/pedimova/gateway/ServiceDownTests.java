package br.com.pedimova.gateway;

import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The gateway with no service behind it: it says so, and stays up for the other routes.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@ExtendWith(OutputCaptureExtension.class)
class ServiceDownTests {

	@LocalServerPort
	private int port;

	@DynamicPropertySource
	static void nobodyAnswers(DynamicPropertyRegistry registry) throws Exception {
		try (ServerSocket free = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
			String address = "http://127.0.0.1:" + free.getLocalPort();
			registry.add("pedimova.services.masterdata", () -> address);
			registry.add("pedimova.services.inventory", () -> address);
			registry.add("pedimova.services.orders", () -> address);
			registry.add("pedimova.services.payments", () -> address);
			registry.add("pedimova.services.notifications", () -> address);
			registry.add("pedimova.services.ops", () -> address);
		}
		TestIdentityProvider.register(registry);
	}

	@Test
	void saysThatTheServiceIsNotAvailable(CapturedOutput output) throws Exception {
		HttpResponse<String> answer = get("/api/customers?search=52998224725");

		assertThat(answer.statusCode()).isEqualTo(503);
		assertThat(answer.headers().firstValue("Content-Type")).contains("application/problem+json");
		assertThat(answer.body()).contains("not available").doesNotContain("127.0.0.1").doesNotContain("52998224725");
		assertThat(output).contains("masterdata gave no answer: UNAVAILABLE").doesNotContain("52998224725");
	}

	@Test
	void saysWhichServiceIsNotAvailable(CapturedOutput output) throws Exception {
		assertThat(get("/api/stock/balances").statusCode()).isEqualTo(503);
		assertThat(output).contains("inventory gave no answer: UNAVAILABLE");
		assertThat(get("/api/orders").statusCode()).isEqualTo(503);
		assertThat(output).contains("orders gave no answer: UNAVAILABLE");
		assertThat(get("/api/payments").statusCode()).isEqualTo(503);
		assertThat(output).contains("payments gave no answer: UNAVAILABLE");
		assertThat(get("/api/notifications/orders/1042").statusCode()).isEqualTo(503);
		assertThat(output).contains("notifications gave no answer: UNAVAILABLE");
		assertThat(get("/api/ops/events").statusCode()).isEqualTo(503);
		assertThat(output).contains("ops gave no answer: UNAVAILABLE");
	}

	@Test
	void staysReady() throws Exception {
		assertThat(get("/actuator/health/readiness").statusCode()).isEqualTo(200);
	}

	private HttpResponse<String> get(String path) throws Exception {
		HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + this.port + path))
			.header("Authorization", "Bearer " + TestIdentityProvider.tokenFor("ADMIN"))
			.build();
		return HttpClient.newHttpClient().send(request, BodyHandlers.ofString());
	}

}
