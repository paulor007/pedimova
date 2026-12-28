package br.com.pedimova.payment.api.controller;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import br.com.pedimova.payment.Payments;
import br.com.pedimova.payment.PostgresTestConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The door the provider knocks at (RF20). Nobody there has an account: only the signature
 * tells who it is, and what is not signed changes nothing.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresTestConfiguration.class)
class ProviderWebhookTests {

	private static final String SECRET = "webhook-development-secret";

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	private Payments payments;

	private UUID payment;

	@BeforeEach
	void aPixThatWaits() {
		this.payments = new Payments(this.jdbc, this.transaction);
		this.payment = this.payments.payment(1042, "PIX", 32880, "AWAITING_PAYMENT", Instant.now().minusSeconds(60));
	}

	@AfterEach
	void clean() {
		this.payments.removeAll();
	}

	@Test
	void takesASignedConfirmation() {
		assertThat(signed(confirmation(this.payment, "APPROVED"))).hasStatus(204);

		assertThat(status()).isEqualTo("APPROVED");
	}

	// RN13: the provider has to hear yes, or it would never stop.
	@Test
	void saysYesToARepeatedConfirmation() {
		signed(confirmation(this.payment, "APPROVED"));

		assertThat(signed(confirmation(this.payment, "APPROVED"))).hasStatus(204);

		assertThat(this.jdbc.sql("SELECT outcome FROM payment_confirmation ORDER BY line").query(String.class).list())
			.containsExactly("PROCESSED", "DUPLICATE_IGNORED");
		assertThat(this.jdbc.sql("SELECT count(*) FROM outbox_event").query(Integer.class).single()).isEqualTo(1);
	}

	@Test
	void refusesWhatTheProviderDidNotSign() {
		String body = confirmation(this.payment, "APPROVED");
		String now = String.valueOf(Instant.now().getEpochSecond());

		assertThat(send("m1", now, "v1," + signature("m1." + now + "." + body, "another secret"), body)).hasStatus(401);
		assertThat(send("m1", now, "v1," + signature("m1." + now + "." + body, SECRET),
				body.replace("APPROVED", "DECLINED")))
			.hasStatus(401);
		assertThat(send("m2", now, "v1," + signature("m1." + now + "." + body, SECRET), body)).hasStatus(401);
		assertThat(send("m1", now, "", body)).hasStatus(401);
		assertThat(send("m1", "agora", "v1," + signature("m1.agora." + body, SECRET), body)).hasStatus(401);
		assertThat(this.mvc.post().uri("/webhooks/provider").contentType(MediaType.APPLICATION_JSON).content(body))
			.hasStatus(401);
		assertNothingChanged();
	}

	// Someone who saw one go by cannot send it again another day.
	@ParameterizedTest
	@ValueSource(longs = { -6, 6 })
	void refusesASignatureOfAnotherTime(long minutes) {
		String body = confirmation(this.payment, "APPROVED");
		String then = String.valueOf(Instant.now().plus(Duration.ofMinutes(minutes)).getEpochSecond());

		assertThat(send("m1", then, "v1," + signature("m1." + then + "." + body, SECRET), body)).hasStatus(401);
		assertNothingChanged();
	}

	@Test
	void takesOneGoodSignatureAmongOthers() {
		String body = confirmation(this.payment, "APPROVED");
		String now = String.valueOf(Instant.now().getEpochSecond());

		assertThat(send("m1", now, "v1,b2xk v1," + signature("m1." + now + "." + body, SECRET), body)).hasStatus(204);
	}

	@Test
	void doesNotKnowAPaymentOfSomeoneElse() {
		assertThat(signed(confirmation(UUID.randomUUID(), "APPROVED"))).hasStatus(404);
	}

	// The provider sends it again, and by then the payment may be waiting for it.
	@Test
	void asksForAConfirmationThatCameTooEarlyLater() {
		UUID early = this.payments.payment(1043, "PIX", 100, "AWAITING_PROVIDER", Instant.now().minusSeconds(60));

		assertThat(signed(confirmation(early, "APPROVED"))).hasStatus(409);
	}

	@ParameterizedTest
	@ValueSource(strings = { "Isto não é um JSON", "{}", "{\"reference\":\"x\"}" })
	void refusesASignedBodyThatSaysNothing(String body) {
		assertThat(signed(body)).hasStatus(400);
		assertNothingChanged();
	}

	private void assertNothingChanged() {
		assertThat(status()).isEqualTo("AWAITING_PAYMENT");
		assertThat(this.jdbc.sql("SELECT count(*) FROM payment_confirmation").query(Integer.class).single()).isZero();
	}

	private String status() {
		return this.jdbc.sql("SELECT status FROM payment WHERE id = ?")
			.param(this.payment)
			.query(String.class)
			.single();
	}

	private MvcTestResult signed(String body) {
		String now = String.valueOf(Instant.now().getEpochSecond());
		return send("m1", now, "v1," + signature("m1." + now + "." + body, SECRET), body);
	}

	private MvcTestResult send(String id, String timestamp, String signature, String body) {
		return this.mvc.post()
			.uri("/webhooks/provider")
			.contentType(MediaType.APPLICATION_JSON)
			.header("webhook-id", id)
			.header("webhook-timestamp", timestamp)
			.header("webhook-signature", signature)
			.content(body.getBytes(StandardCharsets.UTF_8))
			.exchange();
	}

	// As the simulated provider writes it.
	private static String confirmation(UUID payment, String result) {
		return """
				{"id":"%s","reference":"%s","transactionId":"tx_1","result":"%s","occurredAt":"2026-12-28T12:00:00Z"}
				""".formatted(UUID.randomUUID(), payment, result);
	}

	private static String signature(String content, String secret) {
		try {
			Mac mac = Mac.getInstance("HmacSHA256");
			mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
			return Base64.getEncoder().encodeToString(mac.doFinal(content.getBytes(StandardCharsets.UTF_8)));
		}
		catch (java.security.GeneralSecurityException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
