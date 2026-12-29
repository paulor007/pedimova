package br.com.pedimova.gateway;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse.BodyHandlers;
import java.util.List;
import java.util.Map;

import br.com.pedimova.gateway.RecordingService.Answer;
import br.com.pedimova.gateway.RecordingService.Received;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Which session of the lab a call belongs to (RN26): only who has its key says so.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class LabSessionTests {

	private static final String KEY = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";

	// The first 80 bits of its SHA-256, in Base32, worked out apart from this code.
	private static final String CODE = "lab-5kdgu5l6jq4lvp5i";

	private static final RecordingService orders = RecordingService.start();

	private final HttpClient client = HttpClient.newHttpClient();

	@LocalServerPort
	private int port;

	@DynamicPropertySource
	static void services(DynamicPropertyRegistry registry) {
		registry.add("pedimova.services.orders", orders::address);
		TestIdentityProvider.register(registry);
	}

	@AfterAll
	static void stop() {
		orders.close();
	}

	@BeforeEach
	void startWithNoCall() {
		orders.answers(Answer.of(200, Map.of("Content-Type", "application/json"), "{}"));
	}

	@Test
	void saysTheCodeOfTheSessionAndKeepsTheKey() throws Exception {
		Received received = call("X-Lab-Session", KEY);

		assertThat(received.headers().get("Baggage")).containsExactly("pedimova.lab=" + CODE);
		assertThat(received.headers()).doesNotContainKey("X-lab-session");
		assertThat(received.headers().toString()).doesNotContain(KEY);
	}

	@Test
	void saysNothingWithoutASession() throws Exception {
		assertThat(call().headers()).doesNotContainKey("Baggage");
	}

	// The code is on the orders, for everyone to see.
	@Test
	void doesNotBelieveWhoSaysTheCode() throws Exception {
		assertThat(call("baggage", "pedimova.lab=" + CODE).headers()).doesNotContainKey("Baggage");
		assertThat(call("Baggage", "pedimova.lab=" + CODE, "baggage", "other=1").headers())
			.doesNotContainKey("Baggage");
		assertThat(call("X-Lab-Session", CODE).headers()).doesNotContainKey("Baggage");
	}

	@Test
	void keepsOnlyItsOwnBaggage() throws Exception {
		String another = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";

		assertThat(call("baggage", "pedimova.lab=" + CODE, "X-Lab-Session", another).headers().get("Baggage"))
			.containsExactly("pedimova.lab=" + LabSessionFilter.codeOf(another))
			.doesNotContain("pedimova.lab=" + CODE);
	}

	@ParameterizedTest
	@ValueSource(strings = { "", "short", KEY + "A", "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh ",
			"AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh=" })
	void ignoresWhatIsNoKey(String key) throws Exception {
		assertThat(call("X-Lab-Session", key).headers()).doesNotContainKey("Baggage");
	}

	private Received call(String... headers) throws Exception {
		orders.answers(Answer.of(200, Map.of("Content-Type", "application/json"), "{}"));
		HttpRequest.Builder request = HttpRequest
			.newBuilder(URI.create("http://127.0.0.1:" + this.port + "/api/orders"))
			.header("Authorization", "Bearer " + TestIdentityProvider.tokenFor("ADMIN"));
		for (int index = 0; index < headers.length; index += 2) {
			request.header(headers[index], headers[index + 1]);
		}
		assertThat(this.client.send(request.build(), BodyHandlers.ofString()).statusCode()).isEqualTo(200);
		List<Received> received = orders.received();
		assertThat(received).hasSize(1);
		return received.getFirst();
	}

}
