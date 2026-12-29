package br.com.pedimova.payment.api.controller;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import br.com.pedimova.payment.Payments;
import br.com.pedimova.payment.PostgresTestConfiguration;
import br.com.pedimova.payment.SecurityTestConfiguration;
import br.com.pedimova.payment.domain.exception.NotWaitingForPaymentException;
import br.com.pedimova.payment.domain.exception.ProviderNotAnsweringException;
import br.com.pedimova.payment.domain.model.ProviderAttempt;
import br.com.pedimova.payment.domain.model.SimulatedAct;
import br.com.pedimova.payment.domain.service.Provider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.mockito.InOrder;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/*
 * What the screens read of the payments (T06, T12, T13), and the button that pays one in
 * the simulated provider.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class PaymentQueryTests {

	private static final String SESSION = "lab-7f3kq2m5xw4tb6ha";

	private static final Instant DAY = Instant.parse("2026-12-20T12:00:00Z");

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@MockitoBean
	private Provider provider;

	private Payments payments;

	private UUID refunded;

	private UUID waiting;

	@BeforeEach
	void somePayments() {
		this.payments = new Payments(this.jdbc, this.transaction);
		this.payments.payment(1001, "CARD", 5000, "APPROVED", DAY);
		this.payments.payment(1002, "CARD", 200, "DECLINED", DAY.plusSeconds(3600));
		this.refunded = this.payments.payment(1003, "PIX", 9000, "REFUNDED", DAY.plusSeconds(7200));
		this.waiting = this.payments.payment(1004, "PIX", 200, "AWAITING_PAYMENT", DAY.plusSeconds(10800));
	}

	@AfterEach
	void clean() {
		this.payments.removeAll();
	}

	@Test
	void listsTheNewestFirst() {
		assertThat(orders("/payments")).containsExactly(1004, 1003, 1002, 1001);
		assertThat(this.mvc.get().uri("/payments")).bodyJson()
			.extractingPath("$.items[0]")
			.asMap()
			.containsEntry("id", this.waiting.toString())
			.containsEntry("shortId", "pay_" + this.waiting.toString().substring(0, 6))
			.containsEntry("method", "PIX")
			.containsEntry("amountCents", 200)
			.containsEntry("status", "AWAITING_PAYMENT")
			.containsEntry("expiresAt", "2026-12-20T15:15:00Z")
			.containsEntry("createdAt", "2026-12-20T15:00:00Z");
		assertThat(this.mvc.get().uri("/payments?method=CARD")).bodyJson()
			.extractingPath("$.items[*].expiresAt")
			.asArray()
			.containsExactly(null, null);
	}

	@Test
	void filtersByWhatTheScreenOffers() {
		assertThat(orders("/payments?status=APPROVED&status=REFUNDED")).containsExactly(1003, 1001);
		assertThat(orders("/payments?method=CARD")).containsExactly(1002, 1001);
		assertThat(orders("/payments?method=CARD&status=DECLINED")).containsExactly(1002);
		assertThat(orders("/payments?createdFrom=2026-12-20T13:00:00Z&createdBefore=2026-12-20T15:00:00Z"))
			.containsExactly(1003, 1002);
		assertThat(orders("/payments?status=EXPIRED")).isEmpty();
	}

	@Test
	void sortsByAmount() {
		assertThat(orders("/payments?sortColumn=AMOUNT&direction=ASC")).containsExactly(1002, 1004, 1001, 1003);
	}

	// The panel shows first what is about to expire, which is not what came first: a
	// charge that the provider was late to make expires later.
	@Test
	void sortsWhatWaitsByItsDeadline() {
		UUID late = this.payments.payment(1005, "PIX", 300, "AWAITING_PAYMENT", DAY.plusSeconds(10_000));
		this.payments.payment(1006, "PIX", 300, "AWAITING_PROVIDER", DAY);
		assertThat(orders("/payments?status=AWAITING_PAYMENT&sortColumn=EXPIRES_AT&direction=ASC"))
			.containsExactly(1005, 1004);

		this.jdbc.sql("UPDATE payment SET expires_at = expires_at + interval '1 hour' WHERE id = ?")
			.param(late)
			.update();

		assertThat(orders("/payments?status=AWAITING_PAYMENT&sortColumn=EXPIRES_AT&direction=ASC"))
			.containsExactly(1004, 1005);
	}

	@Test
	void comesInPagesOfTwenty() {
		for (int number = 2001; number <= 2020; number++) {
			this.payments.payment(number, "PIX", 1, "AWAITING_PAYMENT", DAY.plusSeconds(20_000 + number));
		}

		assertThat(orders("/payments")).hasSize(20).startsWith(2020);
		assertThat(orders("/payments?page=2")).containsExactly(1004, 1003, 1002, 1001);
		assertThat(this.mvc.get().uri("/payments?page=9")).bodyJson().extractingPath("$.page").isEqualTo(2);
	}

	@ParameterizedTest
	@ValueSource(strings = { "status=LOST", "method=CASH", "createdFrom=ontem", "sortColumn=NAME", "page=um" })
	void refusesAFilterItDoesNotKnow(String filter) {
		assertThat(this.mvc.get().uri("/payments?" + filter)).hasStatus(400);
	}

	@Test
	void showsEverythingAboutAPayment() {
		this.jdbc
			.sql("INSERT INTO payment_attempt VALUES (?, 0, now(), 'TIMED_OUT', NULL), (?, 1, now(), 'CREATED', 87)")
			.params(this.refunded, this.refunded)
			.update();
		this.jdbc
			.sql("""
					INSERT INTO payment_confirmation
					VALUES (?, 0, now(), 'tx_1', 'APPROVED', 'PROCESSED'), (?, 1, now(), 'tx_1', 'APPROVED', 'DUPLICATE_IGNORED')
					""")
			.params(this.refunded, this.refunded)
			.update();

		assertThat(this.mvc.get().uri("/payments/{id}", this.refunded)).hasStatusOk().bodyJson().isLenientlyEqualTo("""
				{"orderNumber": 1003, "method": "PIX", "amountCents": 9000, "status": "REFUNDED",
				 "declineReason": null, "nextAttemptAt": null,
				 "charge": {"providerChargeId": "ch_1003", "pixCode": "PIX-SIMULADO-1003",
				            "expiresAt": "2026-12-20T14:15:00Z", "cardLastDigits": null},
				 "attempts": [{"outcome": "TIMED_OUT", "responseTimeMs": null},
				              {"outcome": "CREATED", "responseTimeMs": 87}],
				 "confirmations": [{"providerTransactionId": "tx_1", "result": "APPROVED", "outcome": "PROCESSED"},
				                   {"outcome": "DUPLICATE_IGNORED"}],
				 "refund": {"late": false}}
				""");
	}

	@Test
	void findsThePaymentOfAnOrder() {
		assertThat(this.mvc.get().uri("/payments/orders/1003")).bodyJson()
			.extractingPath("$.id")
			.isEqualTo(this.refunded.toString());
		assertThat(this.mvc.get().uri("/payments/orders/1999")).hasStatus(404);
	}

	@Test
	void paysInTheSimulatedProvider() {
		assertThat(this.mvc.post().uri("/payments/{id}/simulated-payment", this.waiting)).hasStatus(202);

		verify(this.provider).play(this.waiting, SimulatedAct.PAY, null);
	}

	// The faults made on purpose stay in the lab.
	@ParameterizedTest
	@ValueSource(strings = { "simulated-refusal", "simulated-confirmation" })
	void doesNothingElseOutOfTheLab(String act) {
		assertThat(this.mvc.post().uri("/payments/{id}/" + act, this.waiting)).hasStatus(403)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:another-lab-session");
		verify(this.provider, never()).play(any(), any(), any());
	}

	// The code of a session is on its orders, for everyone to see. It is not enough.
	@Test
	void playsTheCustomerOnlyForTheSessionOfTheOrder() {
		UUID payment = this.payments.ofTheLab(1007, SESSION, DAY);

		for (String baggage : new String[] { null, "pedimova.lab=lab-aaaaaaaaaaaaaaaa", "pedimova.lab=lab-7F3K" }) {
			for (String act : List.of("simulated-payment", "simulated-refusal", "simulated-confirmation")) {
				assertThat(play(payment, act, baggage)).hasStatus(403);
			}
		}
		verify(this.provider, never()).play(any(), any(), any());

		assertThat(play(payment, "simulated-payment", "pedimova.lab=" + SESSION)).hasStatus(202);
		assertThat(play(payment, "simulated-refusal", "pedimova.lab=" + SESSION)).hasStatus(202);
		assertThat(play(payment, "simulated-confirmation", "pedimova.lab=" + SESSION)).hasStatus(202);

		InOrder inOrder = inOrder(this.provider);
		for (SimulatedAct act : SimulatedAct.values()) {
			inOrder.verify(this.provider).play(payment, act, SESSION);
		}
	}

	@Test
	void findsThePaymentsOfTheLabAndTheOthers() {
		UUID payment = this.payments.ofTheLab(1007, SESSION, DAY.plusSeconds(20_000));
		this.payments.ofTheLab(1008, "lab-aaaaaaaaaaaaaaaa", DAY.plusSeconds(30_000));

		assertThat(orders("/payments?lab=true")).containsExactly(1008, 1007);
		assertThat(orders("/payments?lab=false")).containsExactly(1004, 1003, 1002, 1001);
		assertThat(orders("/payments?labSession=" + SESSION)).containsExactly(1007);
		assertThat(this.mvc.get().uri("/payments?labSession=" + SESSION)).bodyJson()
			.extractingPath("$.items[0].labSession")
			.isEqualTo(SESSION);
		assertThat(this.mvc.get().uri("/payments/{id}", payment)).bodyJson()
			.extractingPath("$.labSession")
			.isEqualTo(SESSION);
	}

	@Test
	void saysWhyItCouldNotPay() {
		willThrow(new NotWaitingForPaymentException(this.refunded)).given(this.provider).play(any(), any(), any());
		assertThat(this.mvc.post().uri("/payments/{id}/simulated-payment", this.refunded)).hasStatus(409)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:not-waiting-for-payment");

		willThrow(new ProviderNotAnsweringException(ProviderAttempt.Outcome.NOT_SENT, "the circuit is open"))
			.given(this.provider)
			.play(any(), any(), any());
		assertThat(this.mvc.post().uri("/payments/{id}/simulated-payment", this.waiting)).hasStatus(503)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:provider-unavailable");
	}

	private MvcTestResult play(UUID payment, String act, String baggage) {
		return this.mvc.post().uri("/payments/{id}/" + act, payment).headers((headers) -> {
			if (baggage != null) {
				headers.set("baggage", baggage);
			}
		}).exchange();
	}

	private List<Integer> orders(String address) {
		String body = new String(this.mvc.get().uri(address).exchange().getResponse().getContentAsByteArray());
		return com.jayway.jsonpath.JsonPath.read(body, "$.items[*].orderNumber");
	}

}
