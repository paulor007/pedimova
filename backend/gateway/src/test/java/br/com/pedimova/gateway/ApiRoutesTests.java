package br.com.pedimova.gateway;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Duration;
import java.util.List;
import java.util.Map;

import br.com.pedimova.gateway.RecordingService.Answer;
import br.com.pedimova.gateway.RecordingService.Received;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The gateway over the network, from both sides: a client that sends what a browser
 * would, and a service that keeps what reached it.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT, properties = "spring.http.clients.read-timeout=500ms")
@ExtendWith(OutputCaptureExtension.class)
class ApiRoutesTests {

	private static final String ID = "01a2b92a-fd50-7a7f-9216-735cfa93cd8b";

	private static final RecordingService masterdata = start();

	private final HttpClient client = HttpClient.newHttpClient();

	@LocalServerPort
	private int port;

	@Value("${server.address}")
	private String address;

	@DynamicPropertySource
	static void services(DynamicPropertyRegistry registry) {
		registry.add("pedimova.services.masterdata", masterdata::address);
	}

	@AfterAll
	static void stop() {
		masterdata.close();
	}

	@BeforeEach
	void answersOk() {
		masterdata.answers(Answer.of(200, Map.of("Content-Type", "application/json"), "{}"));
	}

	@ParameterizedTest
	@ValueSource(strings = { "/products", "/products?search=caf%C3%A9%20forte&page=2", "/products/" + ID,
			"/products/" + ID + "/active", "/customers", "/customers?search=529.982.247-25", "/customers/" + ID })
	void passesEachRouteOnWithoutTheApiInFront(String route) throws Exception {
		assertThat(send(request("/api" + route)).statusCode()).isEqualTo(200);

		assertThat(masterdata.received()).singleElement().extracting(Received::address).isEqualTo(route);
	}

	@Test
	void passesOnWhatAChangeCarries() throws Exception {
		String body = "{\"name\":\"Pão de queijo\"}";
		HttpRequest change = request("/api/products/" + ID).header("Authorization", "Bearer the-token")
			.header("Content-Type", "application/json")
			.header("If-Match", "\"3\"")
			.PUT(BodyPublishers.ofString(body))
			.build();

		send(change);

		Received received = masterdata.received().getFirst();
		assertThat(received.method()).isEqualTo("PUT");
		assertThat(received.body()).isEqualTo(body);
		assertThat(received.headers()).containsEntry("Authorization", List.of("Bearer the-token"))
			.containsEntry("If-match", List.of("\"3\""));
		assertThat(received.headers().getFirst("Content-Type")).startsWith("application/json");
	}

	@Test
	void passesOnTheConfirmationOfADeletion() throws Exception {
		masterdata.answers(Answer.of(204, Map.of(), ""));

		HttpResponse<String> answer = send(request("/api/customers/" + ID).header("If-Match", "\"0\"")
			.header("Deletion-Confirmation", "52998224725")
			.DELETE()
			.build());

		assertThat(answer.statusCode()).isEqualTo(204);
		assertThat(answer.body()).isEmpty();
		assertThat(masterdata.received().getFirst().headers().getFirst("Deletion-Confirmation"))
			.isEqualTo("52998224725");
	}

	@Test
	void givesBackTheAnswerOfTheServiceAsItIs() throws Exception {
		String problem = "{\"type\":\"urn:pedimova:problem:record-in-use\",\"status\":409}";
		masterdata
			.answers(Answer.of(409, Map.of("Content-Type", "application/problem+json", "ETag", "\"7\""), problem));

		HttpResponse<String> answer = send(request("/api/products/" + ID));

		assertThat(answer.statusCode()).isEqualTo(409);
		assertThat(answer.body()).isEqualTo(problem);
		assertThat(answer.headers().firstValue("Content-Type")).contains("application/problem+json");
		assertThat(answer.headers().firstValue("ETag")).contains("\"7\"");
	}

	@Test
	void doesNotFollowARedirectOfAService() throws Exception {
		masterdata.answers(Answer.of(302, Map.of("Location", "/products/elsewhere"), ""));

		assertThat(send(request("/api/products")).statusCode()).isEqualTo(302);

		assertThat(masterdata.received()).hasSize(1);
	}

	// The service writes the address of a new record from these headers. A caller
	// that sends its own could make it write any address.
	@Test
	void saysWhichAddressThePersonUsedAndBelievesNoOneElse() throws Exception {
		send(request("/api/products").header("X-Forwarded-Host", "evil.example")
			.header("X-Forwarded-Proto", "https")
			.header("X-Forwarded-Prefix", "/evil")
			.header("X-Forwarded-Port", "666")
			.header("X-Forwarded-For", "203.0.113.9")
			.header("Forwarded", "host=evil.example;proto=https;for=203.0.113.9"));

		Received received = masterdata.received().getFirst();
		assertThat(received.headers().toString()).doesNotContain("evil").doesNotContain("203.0.113.9");
		assertThat(received.headers()).containsEntry("X-forwarded-host", List.of("127.0.0.1:" + this.port))
			.containsEntry("X-forwarded-proto", List.of("http"))
			.containsEntry("X-forwarded-prefix", List.of("/api"))
			.containsEntry("X-forwarded-port", List.of(String.valueOf(this.port)));
	}

	@ParameterizedTest
	@ValueSource(strings = { "/api", "/api/", "/api/actuator/health", "/api/v3/api-docs", "/api/swagger-ui.html",
			"/api/orders", "/api/productsx", "/products", "/customers/" + ID, "/actuator/env",
			"/api/products/../actuator/health", "/api/products/../../actuator/health",
			"/api/products/%2e%2e/actuator/health", "/api/customers/./../v3/api-docs",
			"/api/products/..;x=1/actuator/health" })
	void answersThatThereIsNoSuchRouteAndNeverAsksAService(String path) throws Exception {
		HttpResponse<String> answer = send(request(path));

		assertThat(answer.statusCode()).isIn(400, 404);
		assertThat(masterdata.received()).isEmpty();
	}

	@Test
	void describesARouteThatDoesNotExistAsAProblem() throws Exception {
		HttpResponse<String> answer = send(request("/api/orders"));

		assertThat(answer.statusCode()).isEqualTo(404);
		assertThat(answer.headers().firstValue("Content-Type")).contains("application/problem+json");
	}

	@Test
	void saysThatAServiceTookTooLong(CapturedOutput output) throws Exception {
		masterdata.answers(new Answer(200, Map.of(), "", Duration.ofSeconds(2)));

		HttpResponse<String> answer = send(request("/api/customers?search=52998224725"));

		assertThat(answer.statusCode()).isEqualTo(504);
		assertThat(answer.headers().firstValue("Content-Type")).contains("application/problem+json");
		assertThat(answer.body()).contains("took too long").doesNotContain("52998224725");
		assertThat(output).contains("masterdata gave no answer: TIMEOUT").doesNotContain("52998224725");
		assertThat(masterdata.received()).hasSize(1);
	}

	@Test
	void isReadyAndShowsNothingElseOfItself() throws Exception {
		assertThat(send(request("/actuator/health/readiness")).body()).contains("\"UP\"");
		assertThat(send(request("/actuator/env")).statusCode()).isEqualTo(404);
	}

	@Test
	void answersOnlyThisMachineUnlessToldOtherwise() {
		assertThat(this.address).isEqualTo("127.0.0.1");
	}

	private HttpRequest.Builder request(String path) {
		return HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + this.port + path));
	}

	private HttpResponse<String> send(HttpRequest.Builder request) throws Exception {
		return send(request.build());
	}

	private HttpResponse<String> send(HttpRequest request) throws Exception {
		return this.client.send(request, BodyHandlers.ofString());
	}

	private static RecordingService start() {
		try {
			return new RecordingService();
		}
		catch (IOException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
