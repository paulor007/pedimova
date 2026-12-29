package br.com.pedimova.payment.infrastructure.provider;

import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import br.com.pedimova.payment.domain.exception.NotWaitingForPaymentException;
import br.com.pedimova.payment.domain.exception.ProviderNotAnsweringException;
import br.com.pedimova.payment.domain.model.PaymentMethod;
import br.com.pedimova.payment.domain.model.ProviderAttempt.Outcome;
import br.com.pedimova.payment.domain.model.ProviderCall;
import br.com.pedimova.payment.domain.model.ProviderCharge;
import br.com.pedimova.payment.domain.model.ProviderCharge.State;
import br.com.pedimova.payment.domain.model.ProviderStep;
import br.com.pedimova.payment.domain.model.SimulatedAct;
import br.com.pedimova.payment.domain.service.PaymentProperties;
import br.com.pedimova.payment.infrastructure.provider.RecordingService.Answer;
import br.com.pedimova.payment.infrastructure.provider.RecordingService.Received;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

/*
 * The calls to the provider as they go through the network, and what counts as an answer.
 */
class HttpProviderTests {

	private static final Map<String, String> JSON = Map.of("Content-Type", "application/json");

	private final RecordingService service = RecordingService.start();

	private final UUID payment = UUID.randomUUID();

	private HttpProvider provider;

	@BeforeEach
	void connect() {
		JdkClientHttpRequestFactory requests = new JdkClientHttpRequestFactory();
		requests.setReadTimeout(Duration.ofMillis(300));
		this.provider = new HttpProvider(RestClient.builder().requestFactory(requests),
				new ProviderProperties(URI.create(this.service.address()), "the-key"),
				new PaymentProperties(Duration.ofMinutes(15), Duration.ofMinutes(10), Duration.ofMinutes(2)),
				new ProviderCircuits(Clock.systemUTC()), JsonMapper.builder().build());
	}

	@AfterEach
	void stop() {
		this.service.close();
	}

	@Test
	void asksForAPixUnderTheIdOfThePayment() {
		this.service.answers(charge("PENDING"));

		ProviderCharge charge = this.provider.make(call(ProviderStep.CHARGE, PaymentMethod.PIX));

		assertThat(charge).isEqualTo(new ProviderCharge(State.PENDING, "ch_1", "PIX-SIMULADO-1",
				Instant.parse("2026-12-28T12:15:00Z"), null, "tx_1"));
		Received sent = this.service.received().getFirst();
		assertThat(sent.method()).isEqualTo("PUT");
		assertThat(sent.address()).isEqualTo("/charges/" + this.payment);
		assertThat(sent.headers().getFirst("Authorization")).isEqualTo("Bearer the-key");
		JsonNode body = JsonMapper.builder().build().readTree(sent.body());
		assertThat(body.get("method").asString()).isEqualTo("PIX");
		assertThat(body.get("amountCents").asLong()).isEqualTo(32880);
		assertThat(body.get("validitySeconds").asLong()).isEqualTo(900);
	}

	@Test
	void sendsTheTokenOfACard() {
		this.service.answers(charge("PAID"));

		this.provider.make(call(ProviderStep.CHARGE, PaymentMethod.CARD));

		assertThat(this.service.received().getFirst().body()).contains("\"cardToken\":\"card_1\"");
	}

	@Test
	void closesAndRefundsTheSameCharge() {
		this.service.answers(charge("CANCELLED"), charge("REFUNDED"));

		assertThat(this.provider.make(call(ProviderStep.CLOSE, PaymentMethod.PIX)).state()).isEqualTo(State.CANCELLED);
		assertThat(this.provider.make(call(ProviderStep.REFUND, PaymentMethod.PIX)).state()).isEqualTo(State.REFUNDED);

		assertThat(this.service.received()).extracting(Received::address)
			.containsExactly("/charges/" + this.payment + "/cancellation", "/charges/" + this.payment + "/refund");
	}

	static Stream<Arguments> badAnswers() {
		UUID another = UUID.randomUUID();
		return Stream.of(Arguments.of("500", Answer.of(500, JSON, "{}")), Arguments.of("401", Answer.of(401, JSON, "")),
				Arguments.of("422", Answer.of(422, JSON, "{}")),
				Arguments.of("not JSON", Answer.of(200, JSON, "<html>")),
				Arguments.of("of another charge", Answer.of(200, JSON, "{\"reference\":\"" + another + "\"}")));
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("badAnswers")
	void takesAnErrorForNoAnswer(String description, Answer answer) {
		this.service.answers(answer);

		assertFailure(Outcome.FAILED);
	}

	@Test
	void takesHalfOfAChargeForNoAnswer() {
		this.service.answers(
				Answer.of(200, JSON, "{\"reference\":\"" + this.payment + "\",\"status\":\"PENDING\",\"id\":\"ch\"}"));

		assertFailure(Outcome.FAILED);
	}

	@Test
	void doesNotWaitForeverForAnAnswer() {
		this.service.answers(new Answer(200, JSON, "{}", Duration.ofSeconds(1)));

		assertFailure(Outcome.TIMED_OUT);
	}

	@Test
	void saysThatNobodyIsThere() {
		this.service.close();

		assertFailure(Outcome.TIMED_OUT);
	}

	@Test
	void stopsCallingWhoKeepsFailing() {
		this.service.answers(Answer.of(503, JSON, "{}"));
		for (int i = 0; i < 5; i++) {
			assertFailure(Outcome.FAILED);
		}

		assertFailure(Outcome.NOT_SENT);

		assertThat(this.service.received()).hasSize(5);
	}

	// A wrong key is a mistake to solve, and does not say that the provider is out.
	@Test
	void keepsCallingAfterRefusals() {
		this.service.answers(Answer.of(401, JSON, ""));

		for (int i = 0; i < 8; i++) {
			assertFailure(Outcome.FAILED);
		}

		assertThat(this.service.received()).hasSize(8);
	}

	@Test
	void playsThePersonWhoPays() {
		this.service.answers(charge("PAID"));

		this.provider.play(this.payment, SimulatedAct.PAY);

		Received sent = this.service.received().getFirst();
		assertThat(sent.address()).isEqualTo("/simulation/charges/" + this.payment + "/payment");
		assertThat(sent.body()).isEqualTo("{\"approved\":true}");
	}

	// Who pays is the customer. The calls of this service that failed do not stop them,
	// and
	// what they do is not a sign that the calls of this service are going well.
	@Test
	void letsThePersonPayWhileTheCircuitIsOpen() {
		this.service.answers(Answer.of(503, JSON, "{}"));
		for (int i = 0; i < 5; i++) {
			assertFailure(Outcome.FAILED);
		}
		this.service.answers(charge("PAID"));

		this.provider.play(this.payment, SimulatedAct.PAY);

		assertThat(this.service.received().getLast().address())
			.isEqualTo("/simulation/charges/" + this.payment + "/payment");
		assertFailure(Outcome.NOT_SENT);
	}

	@Test
	void saysThatThereIsNothingToPay() {
		for (int status : List.of(404, 409)) {
			this.service.answers(Answer.of(status, JSON, "{}"));
			assertThatExceptionOfType(NotWaitingForPaymentException.class)
				.isThrownBy(() -> this.provider.play(this.payment, SimulatedAct.PAY));
		}
	}

	private void assertFailure(Outcome outcome) {
		assertThatExceptionOfType(ProviderNotAnsweringException.class)
			.isThrownBy(() -> this.provider.make(call(ProviderStep.CHARGE, PaymentMethod.CARD)))
			.satisfies((ex) -> assertThat(ex.getOutcome()).isEqualTo(outcome))
			// Its message goes to the log.
			.withMessageNotContaining("card_1")
			.withMessageNotContaining("the-key");
	}

	private ProviderCall call(ProviderStep step, PaymentMethod method) {
		return new ProviderCall(this.payment, step, method, 32880, (method == PaymentMethod.CARD) ? "card_1" : null,
				null, null);
	}

	private Answer charge(String status) {
		return Answer.of(200, JSON, """
				{"reference":"%s","id":"ch_1","method":"PIX","status":"%s","pixCode":"PIX-SIMULADO-1",
				 "expiresAt":"2026-12-28T12:15:00Z","transactionId":"tx_1","somethingNew":[1]}
				""".formatted(this.payment, status));
	}

}
