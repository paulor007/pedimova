package br.com.pedimova.provider;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import br.com.pedimova.provider.RecordingService.Answer;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The faults of the lab (RN27): only for the charges of the session that turned them on.
 */
class LabFaultsTests extends ProviderTest {

	private static final RecordingService ops = RecordingService.start();

	private static final String SESSION = "pedimova.lab=lab-7f3kq2m5xw4tb6ha";

	private static final Map<String, Object> PIX = Map.of("method", "PIX", "amountCents", 32880, "validitySeconds",
			900);

	private final UUID reference = UUID.randomUUID();

	@Autowired
	private MeterRegistry meterRegistry;

	@DynamicPropertySource
	static void address(DynamicPropertyRegistry registry) {
		registry.add("pedimova.provider.lab", ops::address);
	}

	@AfterAll
	static void stop() {
		ops.close();
	}

	@BeforeEach
	void withoutFaults() {
		faults("");
	}

	@Test
	void answersNothingButErrorsWhenItIsDown() {
		faults("\"PROVIDER_DOWN\"");

		assertThat(charge(SESSION, PIX)).hasStatus(503);

		assertThat(this.jdbc.sql("SELECT count(*) FROM charge").query(Integer.class).single()).isZero();
		assertThat(ops.received()).singleElement()
			.satisfies((question) -> assertThat(question.address()).isEqualTo("/lab/faults/lab-7f3kq2m5xw4tb6ha"));
	}

	// The shop does not even ask.
	@ParameterizedTest
	@ValueSource(strings = { "", "another=1", "pedimova.lab=lab-1", "pedimova.lab=../../actuator" })
	void neverFailsForWhoIsNotInTheLab(String baggage) {
		faults("\"PROVIDER_DOWN\",\"PROVIDER_SLOW\",\"CARDS_REFUSED\"");

		assertThat(charge(baggage, PIX)).hasStatusOk();
		assertThat(card(UUID.randomUUID(), token("4111111111111111")).get("status").asString()).isEqualTo("PAID");

		assertThat(ops.received()).isEmpty();
	}

	// Who charges has already given up, and finds the charge made when it asks again.
	@Test
	void takesLongerThanAnyoneWaitsWhenItIsSlow() {
		faults("\"PROVIDER_SLOW\"");
		long start = System.nanoTime();

		MvcTestResult late = charge(SESSION, PIX);

		assertThat(Duration.ofNanos(System.nanoTime() - start)).isGreaterThan(Duration.ofSeconds(4));
		faults("");
		assertThat(bodyOf(late)).isEqualTo(bodyOf(charge(SESSION, PIX)));
	}

	@Test
	void refusesEveryCard() {
		faults("\"CARDS_REFUSED\"");

		JsonNode refused = bodyOf(charge(SESSION,
				Map.of("method", "CARD", "amountCents", 146350, "cardToken", token("4111111111111111"))));

		assertThat(refused.get("status").asString()).isEqualTo("DECLINED");
		assertThat(refused.get("refusal").asString()).isEqualTo("REFUSED_BY_ISSUER");
		assertThat(refused.get("cardLastDigits").asString()).isEqualTo("1111");
		assertThat(bodyOf(charge(UUID.randomUUID(), SESSION, PIX)).get("status").asString()).isEqualTo("PENDING");
	}

	// The person who plays the customer, and the browser with the card, are not the
	// provider that fails.
	@Test
	void stillPaysWhenItIsDown() {
		pix(this.reference);
		faults("\"PROVIDER_DOWN\"");

		assertThat(this.mvc.post()
			.uri("/simulation/charges/{reference}/payment", this.reference)
			.header("Authorization", "Bearer payments-development-key")
			.header("baggage", SESSION)
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"approved\":true}")).hasStatusOk();
	}

	static Stream<Arguments> waysOfNotSaying() {
		return Stream.of(Arguments.of(Answer.of(503, Map.of(), "")),
				Arguments.of(Answer.of(200, Map.of("Content-Type", "application/json"), "{}")),
				Arguments.of(Answer.of(200, Map.of("Content-Type", "text/html"), "<html>")),
				Arguments.of(new Answer(200, Map.of("Content-Type", "application/json"),
						"{\"faults\":[\"PROVIDER_DOWN\"]}", Duration.ofMillis(1500))));
	}

	// Without who turns them off, there are no faults.
	@ParameterizedTest
	@MethodSource("waysOfNotSaying")
	void worksWhenNobodySaysItsFaults(Answer answer) {
		ops.answers(answer);

		assertThat(charge(SESSION, PIX)).hasStatusOk();
	}

	// RF29: the monitoring is of what happens to everybody.
	@Test
	void leavesTheSimulatedFaultsOutOfTheNumbers() {
		charge(SESSION, PIX);
		long before = this.meterRegistry.get("http.server.requests")
			.tag("uri", "/charges/{reference}")
			.timers()
			.stream()
			.mapToLong((timer) -> timer.count())
			.sum();
		assertThat(before).isPositive();

		faults("\"PROVIDER_DOWN\"");
		assertThat(charge(SESSION, PIX)).hasStatus(503);

		assertThat(this.meterRegistry.get("http.server.requests")
			.timers()
			.stream()
			.filter((timer) -> timer.getId().getTag("uri").startsWith("/charges"))
			.mapToLong((timer) -> timer.count())
			.sum()).isEqualTo(before);
		assertThat(this.meterRegistry.find("http.server.requests").tag("status", "503").timers()).isEmpty();
	}

	private static void faults(String names) {
		ops.answers(Answer.of(200, Map.of("Content-Type", "application/json"), "{\"faults\":[" + names + "]}"));
	}

	private MvcTestResult charge(String baggage, Map<String, Object> request) {
		return charge(this.reference, baggage, request);
	}

	private MvcTestResult charge(UUID reference, String baggage, Map<String, Object> request) {
		return this.mvc.put()
			.uri("/charges/{reference}", reference)
			.header("Authorization", "Bearer payments-development-key")
			.header("baggage", baggage)
			.contentType(MediaType.APPLICATION_JSON)
			.content(this.jsonMapper.writeValueAsString(request))
			.exchange();
	}

}
