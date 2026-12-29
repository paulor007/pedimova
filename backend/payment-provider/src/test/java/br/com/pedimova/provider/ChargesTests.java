package br.com.pedimova.provider;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import br.com.pedimova.provider.Charge.Method;
import br.com.pedimova.provider.Charge.Status;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;

import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

/*
 * What the payment service counts on: a reference is one charge, however many times it
 * is asked for, and a charge that was closed stays closed.
 */
class ChargesTests extends ProviderTest {

	private final UUID reference = UUID.randomUUID();

	@Autowired
	private Charges charges;

	@Test
	void chargesAPixWithACodeAndADeadline() {
		JsonNode charge = pix(this.reference);

		assertThat(charge.get("status").asString()).isEqualTo("PENDING");
		assertThat(charge.get("id").asString()).startsWith("ch_");
		assertThat(charge.get("pixCode").asString()).startsWith("PIX-SIMULADO-PEDIMOVA-");
		assertThat(Instant.parse(charge.get("expiresAt").asString())).isCloseTo(Instant.now().plusSeconds(900),
				within(Duration.ofSeconds(20)));
	}

	@Test
	void answersTheSameChargeToTheSameReference() {
		assertThat(pix(this.reference)).isEqualTo(pix(this.reference));
		assertThat(count("charge")).isEqualTo(1);
	}

	@Test
	void refusesAReferenceThatIsOfAnotherCharge() {
		pix(this.reference);

		assertThat(put("/charges/" + this.reference, Map.of("method", "PIX", "amountCents", 1))).hasStatus(422);
		assertThat(put("/charges/" + this.reference, Map.of("method", "CARD", "amountCents", 32880))).hasStatus(422);
	}

	@ParameterizedTest
	@CsvSource({ "4111 1111 1111 1111,PAID,,1111", "5555555555554444,PAID,,4444",
			"4000000000009995,DECLINED,INSUFFICIENT_LIMIT,9995", "4000000000000002,DECLINED,REFUSED_BY_ISSUER,0002" })
	void answersACardAtOnce(String number, String status, String refusal, String lastDigits) {
		JsonNode charge = card(this.reference, token(number));

		assertThat(charge.get("status").asString()).isEqualTo(status);
		assertThat(charge.get("refusal").asString(null)).isEqualTo(refusal);
		assertThat(charge.get("cardLastDigits").asString()).isEqualTo(lastDigits);
		assertThat(charge.get("transactionId").asString()).startsWith("tx_");
	}

	// Asked again after an answer that never came, the card is not charged twice.
	@Test
	void takesATokenForOneChargeOnly() {
		String token = token("4111111111111111");

		assertThat(card(this.reference, token)).isEqualTo(card(this.reference, token));
		assertThat(card(UUID.randomUUID(), token).get("refusal").asString()).isEqualTo("INVALID_CARD");
		assertThat(card(UUID.randomUUID(), "card_invented").get("refusal").asString()).isEqualTo("INVALID_CARD");
	}

	@Test
	void cancelsAChargeThatNobodyPaid() {
		pix(this.reference);

		assertThat(cancel().get("status").asString()).isEqualTo("CANCELLED");
		assertThat(cancel().get("status").asString()).isEqualTo("CANCELLED");
		assertThat(post("/simulation/charges/" + this.reference + "/payment", Map.of("approved", true))).hasStatus(409);
	}

	// RN21: the answer to who wants to close it is that it was paid.
	@Test
	void saysThatAChargeToCancelWasPaid() {
		pix(this.reference);
		String transaction = pay(this.reference, true, false).get("transactionId").asString();

		JsonNode charge = cancel();

		assertThat(charge.get("status").asString()).isEqualTo("PAID");
		assertThat(charge.get("transactionId").asString()).isEqualTo(transaction);
	}

	// Who lost the answer to a charge cancels it without knowing whether it was made:
	// the charge that arrives later does not come to life.
	@Test
	void neverMakesAChargeThatWasAlreadyCancelled() {
		assertThat(cancel().get("status").asString()).isEqualTo("CANCELLED");

		JsonNode charge = card(this.reference, token("4111111111111111"));

		assertThat(charge.get("status").asString()).isEqualTo("CANCELLED");
		assertThat(charge.get("transactionId").isNull()).isTrue();
	}

	@RepeatedTest(5)
	void settlesAChargeAndItsCancellationAtTheSameInstant() throws Exception {
		CyclicBarrier together = new CyclicBarrier(2);
		try (ExecutorService threads = Executors.newFixedThreadPool(2)) {
			Future<Charge> made = threads.submit(() -> {
				together.await();
				return this.charges.make(this.reference, new ChargeRequest(Method.PIX, 100L, null, 900), false);
			});
			Future<Charge> cancelled = threads.submit(() -> {
				together.await();
				return this.charges.cancel(this.reference);
			});
			assertThat(made.get().status()).isIn(Status.PENDING, Status.CANCELLED);
			assertThat(cancelled.get().status()).isEqualTo(Status.CANCELLED);
		}
		assertThat(this.charges.find(this.reference).status()).isEqualTo(Status.CANCELLED);
	}

	@Test
	void refundsWhatWasPaidOnce() {
		card(this.reference, token("4111111111111111"));

		assertThat(refund()).isEqualTo(refund());
		assertThat(refund().get("status").asString()).isEqualTo("REFUNDED");
	}

	@Test
	void hasNothingToRefundInAChargeThatWasNotPaid() {
		pix(this.reference);

		assertThat(put("/charges/" + this.reference + "/refund", Map.of())).hasStatus(409);
		assertThat(put("/charges/" + UUID.randomUUID() + "/refund", Map.of())).hasStatus(404);
	}

	@Test
	void doesNotTakeThePaymentOfAPixOutOfItsTime() {
		pix(this.reference);
		this.jdbc.sql("UPDATE charge SET expires_at = now() - interval '1 second'").update();

		assertThat(post("/simulation/charges/" + this.reference + "/payment", Map.of("approved", true))).hasStatus(409);
		assertThat(pay(this.reference, true, true).get("status").asString()).isEqualTo("PAID");
	}

	@ParameterizedTest
	@ValueSource(strings = { "/charges/%s", "/charges/%s/cancellation", "/charges/%s/refund",
			"/simulation/charges/%s/payment", "/simulation/charges/%s/confirmation" })
	void asksForTheKeyOfWhoCharges(String route) {
		String path = route.formatted(this.reference);

		assertThat(this.mvc.put().uri(path)).hasStatus(401);
		assertThat(this.mvc.post().uri(path)).hasStatus(401);
		assertThat(this.mvc.get().uri(path).header("Authorization", "Bearer another")).hasStatus(401);
		assertThat(count("charge")).isZero();
	}

	@Test
	void isReadyWithoutAKey() {
		assertThat(this.mvc.get().uri("/actuator/health/readiness")).hasStatusOk();
	}

	private JsonNode cancel() {
		return bodyOf(put("/charges/" + this.reference + "/cancellation", Map.of()));
	}

	private JsonNode refund() {
		return bodyOf(put("/charges/" + this.reference + "/refund", Map.of()));
	}

	private int count(String table) {
		return this.jdbc.sql("SELECT count(*) FROM " + table).query(Integer.class).single();
	}

}
