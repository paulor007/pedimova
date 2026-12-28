package br.com.pedimova.provider;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import br.com.pedimova.provider.RecordingService.Answer;
import br.com.pedimova.provider.RecordingService.Received;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

/*
 * The confirmations on their way, over the network: signed, sent until they are received
 * and, when someone asks, sent again.
 */
class ConfirmationsTests extends ProviderTest {

	private static final RecordingService whoCharges = RecordingService.start();

	private static final Answer RECEIVED = Answer.of(204, Map.of(), "");

	private static final Answer BUSY = Answer.of(503, Map.of(), "");

	private final UUID reference = UUID.randomUUID();

	@Autowired
	private Confirmations confirmations;

	@DynamicPropertySource
	static void address(DynamicPropertyRegistry registry) {
		registry.add("pedimova.provider.webhook.address", () -> whoCharges.address() + "/webhooks/provider");
	}

	@AfterAll
	static void stop() {
		whoCharges.close();
	}

	@BeforeEach
	void chargeAPix() {
		whoCharges.answers(RECEIVED);
		pix(this.reference);
	}

	@Test
	void tellsOfAPaymentWithASignature() throws Exception {
		String transaction = pay(this.reference, true, false).get("transactionId").asString();

		this.confirmations.sendWaiting();
		this.confirmations.sendWaiting();

		assertThat(whoCharges.received()).singleElement().satisfies((received) -> {
			assertThat(received.address()).isEqualTo("/webhooks/provider");
			JsonNode body = this.jsonMapper.readTree(received.body());
			assertThat(body.get("reference").asString()).isEqualTo(this.reference.toString());
			assertThat(body.get("transactionId").asString()).isEqualTo(transaction);
			assertThat(body.get("result").asString()).isEqualTo("APPROVED");
			String id = received.headers().getFirst("webhook-id");
			String timestamp = received.headers().getFirst("webhook-timestamp");
			assertThat(Instant.ofEpochSecond(Long.parseLong(timestamp))).isCloseTo(Instant.now(),
					within(Duration.ofSeconds(20)));
			assertThat(received.headers().getFirst("webhook-signature"))
				.isEqualTo("v1," + signature(id + "." + timestamp + "." + received.body()));
		});
	}

	@Test
	void tellsOfARefusal() {
		pay(this.reference, false, false);

		this.confirmations.sendWaiting();

		assertThat(results()).containsExactly("DECLINED");
	}

	@Test
	void insistsUntilItIsReceived() {
		whoCharges.answers(BUSY, BUSY, RECEIVED);
		pay(this.reference, true, false);

		for (int round = 0; round < 5; round++) {
			this.confirmations.sendWaiting();
			assertThat(whoCharges.received().size()).isLessThanOrEqualTo(3);
			this.jdbc.sql("UPDATE confirmation SET next_try_at = now() WHERE next_try_at IS NOT NULL").update();
		}

		assertThat(whoCharges.received()).hasSize(3)
			.extracting((received) -> received.headers().getFirst("webhook-id"))
			.containsOnly(whoCharges.received().getFirst().headers().getFirst("webhook-id"));
	}

	@Test
	void waitsLongerAndLongerAndThenGivesUp() {
		whoCharges.answers(BUSY);
		pay(this.reference, true, false);

		this.confirmations.sendWaiting();
		this.confirmations.sendWaiting();
		assertThat(whoCharges.received()).hasSize(1);

		this.jdbc.sql("UPDATE confirmation SET tries = 10, next_try_at = now()").update();
		this.confirmations.sendWaiting();
		assertThat(secondsToTheNextTry()).isBetween(50L, 60L);

		this.jdbc.sql("UPDATE confirmation SET tries = 24, next_try_at = now()").update();
		this.confirmations.sendWaiting();
		assertThat(this.jdbc.sql("SELECT next_try_at IS NULL AND received_at IS NULL FROM confirmation")
			.query(Boolean.class)
			.single()).isTrue();
	}

	// RN13: the same transaction, in another message.
	@Test
	void confirmsAgainWhenAsked() {
		pay(this.reference, true, false);
		assertThat(post("/simulation/charges/" + this.reference + "/confirmation", Map.of())).hasStatusOk();

		this.confirmations.sendWaiting();

		List<JsonNode> bodies = whoCharges.received()
			.stream()
			.map(Received::body)
			.map(this.jsonMapper::readTree)
			.toList();
		assertThat(bodies).hasSize(2);
		assertThat(bodies.get(0).get("transactionId")).isEqualTo(bodies.get(1).get("transactionId"));
		assertThat(bodies.get(0).get("id")).isNotEqualTo(bodies.get(1).get("id"));
	}

	@Test
	void hasNothingToConfirmBeforeAPayment() {
		assertThat(post("/simulation/charges/" + this.reference + "/confirmation", Map.of())).hasStatus(409);
	}

	// RN22: the bank of the person lets it through after the charge was cancelled.
	@Test
	void tellsOfAPaymentThatCameLate() {
		put("/charges/" + this.reference + "/cancellation", Map.of());

		assertThat(pay(this.reference, true, true).get("status").asString()).isEqualTo("PAID");
		this.confirmations.sendWaiting();

		assertThat(results()).containsExactly("APPROVED");
	}

	private List<String> results() {
		return whoCharges.received()
			.stream()
			.map((received) -> this.jsonMapper.readTree(received.body()).get("result").asString())
			.toList();
	}

	private long secondsToTheNextTry() {
		return this.jdbc.sql("SELECT extract(epoch FROM next_try_at - now())::bigint FROM confirmation")
			.query(Long.class)
			.single();
	}

	private static String signature(String content) throws Exception {
		Mac mac = Mac.getInstance("HmacSHA256");
		mac.init(new SecretKeySpec("webhook-development-secret".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
		return Base64.getEncoder().encodeToString(mac.doFinal(content.getBytes(StandardCharsets.UTF_8)));
	}

}
