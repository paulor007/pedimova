package br.com.pedimova.payment.infrastructure.provider;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.Function;
import java.util.stream.IntStream;

import br.com.pedimova.payment.ClockTestConfiguration;
import br.com.pedimova.payment.ClockTestConfiguration.MovableClock;
import br.com.pedimova.payment.Payments;
import br.com.pedimova.payment.PostgresTestConfiguration;
import br.com.pedimova.payment.domain.exception.ConfirmationNotExpectedException;
import br.com.pedimova.payment.domain.exception.ProviderNotAnsweringException;
import br.com.pedimova.payment.domain.model.DeclineReason;
import br.com.pedimova.payment.domain.model.Payment;
import br.com.pedimova.payment.domain.model.PaymentConfirmation;
import br.com.pedimova.payment.domain.model.PaymentConfirmation.Result;
import br.com.pedimova.payment.domain.model.PaymentMethod;
import br.com.pedimova.payment.domain.model.PaymentRequest;
import br.com.pedimova.payment.domain.model.PaymentStatus;
import br.com.pedimova.payment.domain.model.ProviderAttempt;
import br.com.pedimova.payment.domain.model.ProviderAttempt.Outcome;
import br.com.pedimova.payment.domain.model.ProviderCall;
import br.com.pedimova.payment.domain.model.ProviderCharge;
import br.com.pedimova.payment.domain.model.ProviderCharge.State;
import br.com.pedimova.payment.domain.model.ProviderStep;
import br.com.pedimova.payment.domain.service.ConfirmationService;
import br.com.pedimova.payment.domain.service.OrderNewsService;
import br.com.pedimova.payment.domain.service.PaymentService;
import br.com.pedimova.payment.domain.service.Provider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.willAnswer;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/*
 * The life of a payment, from the request of its order to the end, with the database and
 * a provider that answers what each test says. The time passes when the test wants.
 */
@SpringBootTest
@Import({ PostgresTestConfiguration.class, ClockTestConfiguration.class })
class ProviderCallsTests {

	private static final String TRANSACTION = "tx_1";

	private final UUID order = UUID.randomUUID();

	@Autowired
	private ProviderCalls providerCalls;

	@Autowired
	private OrderNewsService orderNews;

	@Autowired
	private ConfirmationService confirmations;

	@Autowired
	private PaymentService payments;

	@Autowired
	private MovableClock clock;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@MockitoBean
	private Provider provider;

	@AfterEach
	void removeThePayments() {
		new Payments(this.jdbc, this.transaction).removeAll();
	}

	// RN19: written down first, and the provider knows it by its id.
	@Test
	void writesThePaymentDownBeforeCallingTheProvider() {
		requested(PaymentMethod.PIX);

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.AWAITING_PROVIDER);
		verify(this.provider, never()).make(any());

		answers((call) -> {
			assertThat(call.paymentId()).isEqualTo(payment().getId());
			assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
			return pix(State.PENDING);
		});
		this.providerCalls.makeWaiting(null);

		Payment payment = payment();
		assertThat(payment.getStatus()).isEqualTo(PaymentStatus.AWAITING_PAYMENT);
		assertThat(payment.getPixCode()).isEqualTo("PIX-SIMULADO-1");
		assertThat(payment.getExpiresAt()).isEqualTo(inFifteenMinutes());
		assertThat(outcomes()).containsExactly(Outcome.CREATED);
		assertThat(events()).isEmpty();
	}

	@Test
	void approvesACardAtOnce() {
		requested(PaymentMethod.CARD);
		answers((call) -> {
			assertThat(call.cardToken()).isEqualTo("card_1");
			return card(State.PAID);
		});

		this.providerCalls.makeWaiting(null);

		Payment payment = payment();
		assertThat(payment.getStatus()).isEqualTo(PaymentStatus.APPROVED);
		assertThat(payment.getCardLastDigits()).isEqualTo("1111");
		assertThat(outcomes()).containsExactly(Outcome.APPROVED);
		assertThat(payment.getConfirmations()).isEmpty();
		assertThat(events()).containsExactly("payment.approved");
		assertThat(this.jdbc.sql("SELECT card_token FROM payment").query(String.class).optional()).isEmpty();
	}

	// RN11: there is no second try.
	@Test
	void declinesARefusedCard() {
		requested(PaymentMethod.CARD);
		answers((call) -> card(State.DECLINED));

		this.providerCalls.makeWaiting(null);
		pass(Duration.ofHours(1));

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.DECLINED);
		assertThat(payment().getDeclineReason()).isEqualTo(DeclineReason.REFUSED);
		assertThat(outcomes()).containsExactly(Outcome.DECLINED);
		assertThat(events()).containsExactly("payment.declined REFUSED");
	}

	// RN14, RN19: the same event again, or another one that asks for the same order.
	@Test
	void makesOnePaymentForEachOrder() {
		UUID event = UUID.randomUUID();
		this.orderNews.paymentRequested(event, request(PaymentMethod.PIX));
		this.orderNews.paymentRequested(event, request(PaymentMethod.PIX));
		this.orderNews.paymentRequested(UUID.randomUUID(), request(PaymentMethod.PIX));

		assertThat(this.jdbc.sql("SELECT count(*) FROM payment").query(Integer.class).single()).isEqualTo(1);
	}

	@Test
	void approvesAPixWhenTheProviderConfirms() {
		waitingToBePaid();

		confirm(TRANSACTION, Result.APPROVED);

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.APPROVED);
		assertThat(events()).containsExactly("payment.approved");
		pass(Duration.ofHours(1));
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.APPROVED);
	}

	// RN13: written down every time, and counted once.
	@Test
	void countsARepeatedConfirmationOnce() {
		waitingToBePaid();

		confirm(TRANSACTION, Result.APPROVED);
		confirm(TRANSACTION, Result.APPROVED);
		confirm(TRANSACTION, Result.APPROVED);

		assertThat(payment().getConfirmations()).extracting(PaymentConfirmation::outcome)
			.containsExactly(PaymentConfirmation.Outcome.PROCESSED, PaymentConfirmation.Outcome.DUPLICATE_IGNORED,
					PaymentConfirmation.Outcome.DUPLICATE_IGNORED);
		assertThat(events()).containsExactly("payment.approved");
	}

	@RepeatedTest(3)
	void countsConfirmationsOfTheSameInstantOnce() throws Exception {
		waitingToBePaid();
		CyclicBarrier together = new CyclicBarrier(4);
		try (ExecutorService threads = Executors.newFixedThreadPool(4)) {
			List<Future<Object>> all = IntStream.range(0, 4).mapToObj((i) -> threads.submit(() -> {
				together.await();
				confirm(TRANSACTION, Result.APPROVED);
				return null;
			})).toList();
			for (Future<Object> one : all) {
				one.get();
			}
		}

		assertThat(payment().getConfirmations()).extracting(PaymentConfirmation::outcome)
			.containsOnlyOnce(PaymentConfirmation.Outcome.PROCESSED)
			.hasSize(4);
		assertThat(events()).containsExactly("payment.approved");
	}

	@Test
	void declinesAPixThatThePersonRefuses() {
		waitingToBePaid();

		confirm(TRANSACTION, Result.DECLINED);

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.DECLINED);
		assertThat(events()).containsExactly("payment.declined REFUSED");
	}

	// It may come before the answer that made the charge: the provider sends it again.
	@Test
	void takesNoConfirmationBeforeTheCharge() {
		requested(PaymentMethod.PIX);

		assertThatExceptionOfType(ConfirmationNotExpectedException.class)
			.isThrownBy(() -> confirm(TRANSACTION, Result.APPROVED));
		assertThat(payment().getConfirmations()).isEmpty();
	}

	// RN10, RN21: the charge is closed there before it expires here.
	@Test
	void expiresAPixThatNobodyPaid() {
		waitingToBePaid();
		answers((call) -> pix(State.CANCELLED));

		pass(Duration.ofMinutes(14));
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.AWAITING_PAYMENT);
		pass(Duration.ofMinutes(1));

		assertThat(steps()).containsExactly(ProviderStep.CHARGE, ProviderStep.CLOSE);
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.EXPIRED);
		assertThat(events()).containsExactly("payment.expired");
	}

	// RN21: the word of the provider wins, and its confirmation is then a repeated one.
	@Test
	void approvesAPixPaidAtTheLastInstant() {
		waitingToBePaid();
		answers((call) -> pix(State.PAID));

		pass(Duration.ofMinutes(15));
		confirm(TRANSACTION, Result.APPROVED);

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.APPROVED);
		assertThat(payment().getConfirmations()).extracting(PaymentConfirmation::outcome)
			.containsExactly(PaymentConfirmation.Outcome.PROCESSED, PaymentConfirmation.Outcome.DUPLICATE_IGNORED);
		assertThat(events()).containsExactly("payment.approved");
	}

	// Without the word of the provider nothing expires: it might have been paid.
	@Test
	void doesNotExpireAPixWhileTheProviderDoesNotAnswer() {
		waitingToBePaid();
		answers((call) -> {
			throw silence();
		});

		pass(Duration.ofMinutes(20));
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.AWAITING_PAYMENT);

		answers((call) -> pix(State.CANCELLED));
		pass(Duration.ofMinutes(1));
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.EXPIRED);
	}

	// RN20: after 1, 2, 4 seconds and so on, up to a minute between two tries.
	@Test
	void insistsWithTheProviderLessAndLess() {
		requested(PaymentMethod.PIX);
		answers((call) -> {
			throw silence();
		});
		Instant start = this.clock.instant();

		pass(Duration.ofMinutes(4));

		assertThat(payment().getAttempts()).extracting(ProviderAttempt::attemptedAt)
			.extracting((at) -> Duration.between(start, at).toSeconds())
			.containsExactly(0L, 1L, 3L, 7L, 15L, 31L, 63L, 123L, 183L);
		assertThat(outcomes()).containsOnly(Outcome.TIMED_OUT);
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.AWAITING_PROVIDER);

		answers((call) -> pix(State.PENDING));
		pass(Duration.ofMinutes(1));
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.AWAITING_PAYMENT);
	}

	// RN20: ten minutes, and the order is given up, with or without the provider.
	@ParameterizedTest
	@EnumSource(names = { "CANCELLED", "PENDING" })
	void givesUpAfterTheDeadline(State atTheEnd) {
		requested(PaymentMethod.PIX);
		answers((call) -> {
			if (call.step() == ProviderStep.CLOSE && atTheEnd == State.CANCELLED) {
				return notCharged();
			}
			throw silence();
		});

		pass(Duration.ofMinutes(10).minusSeconds(1));
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.AWAITING_PROVIDER);
		pass(Duration.ofSeconds(1));

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.DECLINED);
		assertThat(payment().getDeclineReason()).isEqualTo(DeclineReason.PROVIDER_UNAVAILABLE);
		assertThat(events()).containsExactly("payment.declined PROVIDER_UNAVAILABLE");
	}

	// The answer to a charge was lost, and the card had been charged. The order was
	// given up in the meantime: the money goes back when the provider is there again.
	@Test
	void givesBackWhatALostAnswerCharged() {
		requested(PaymentMethod.CARD);
		answers((call) -> {
			throw silence();
		});
		pass(Duration.ofMinutes(12));
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.DECLINED);
		this.orderNews.orderCancelled(UUID.randomUUID(), this.order, false);

		answers((call) -> card((call.step() == ProviderStep.REFUND) ? State.REFUNDED : State.PAID));
		pass(Duration.ofMinutes(2));

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.REFUNDED);
		assertThat(events()).containsExactly("payment.declined PROVIDER_UNAVAILABLE", "refund.completed late");
	}

	// The same lost answer, found out in time: the order goes on.
	@Test
	void findsOutThatALostAnswerWasAYes() {
		requested(PaymentMethod.CARD);
		answers((call) -> {
			if (call.step() == ProviderStep.CHARGE) {
				throw silence();
			}
			return card(State.PAID);
		});

		pass(Duration.ofMinutes(10));

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.APPROVED);
		assertThat(events()).containsExactly("payment.approved");
	}

	// RN25: the cancellation came first and left a mark.
	@Test
	void neverChargesAnOrderAlreadyCancelled() {
		this.orderNews.orderCancelled(UUID.randomUUID(), this.order, false);
		requested(PaymentMethod.PIX);

		pass(Duration.ofHours(1));

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.CANCELLED);
		verify(this.provider, never()).make(any());
		assertThat(events()).isEmpty();
	}

	@RepeatedTest(3)
	void settlesARequestAndACancellationOfTheSameInstant() throws Exception {
		CyclicBarrier together = new CyclicBarrier(2);
		try (ExecutorService threads = Executors.newFixedThreadPool(2)) {
			Future<?> asked = threads.submit(() -> {
				together.await();
				requested(PaymentMethod.PIX);
				return null;
			});
			Future<?> cancelled = threads.submit(() -> {
				together.await();
				this.orderNews.orderCancelled(UUID.randomUUID(), this.order, false);
				return null;
			});
			asked.get();
			cancelled.get();
		}

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.CANCELLED);
	}

	@Test
	void hasNothingToCloseBeforeTheFirstCall() {
		requested(PaymentMethod.PIX);
		this.orderNews.orderCancelled(UUID.randomUUID(), this.order, false);

		pass(Duration.ofHours(1));

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.CANCELLED);
		verify(this.provider, never()).make(any());
	}

	// A call without an answer may have made a charge: it is closed all the same.
	@Test
	void closesAChargeThatMayHaveBeenMade() {
		requested(PaymentMethod.CARD);
		answers((call) -> {
			throw silence();
		});
		this.providerCalls.makeWaiting(null);
		this.orderNews.orderCancelled(UUID.randomUUID(), this.order, false);
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.CANCELLED);

		answers((call) -> card((call.step() == ProviderStep.REFUND) ? State.REFUNDED : State.PAID));
		this.providerCalls.makeWaiting(null);

		assertThat(steps()).containsExactly(ProviderStep.CHARGE, ProviderStep.CLOSE, ProviderStep.REFUND);
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.REFUNDED);
		assertThat(events()).containsExactly("refund.completed late");
	}

	// The cancellation comes while the provider is answering: one call at a time.
	@Test
	void closesWhatWasBeingChargedWhenTheOrderWasCancelled() {
		requested(PaymentMethod.CARD);
		answers((call) -> {
			if (call.step() == ProviderStep.CHARGE) {
				this.orderNews.orderCancelled(UUID.randomUUID(), this.order, false);
				this.providerCalls.makeWaiting(null);
				verify(this.provider).make(any());
				return card(State.PAID);
			}
			return card((call.step() == ProviderStep.REFUND) ? State.REFUNDED : State.PAID);
		});

		this.providerCalls.makeWaiting(null);

		assertThat(steps()).containsExactly(ProviderStep.CHARGE, ProviderStep.CLOSE, ProviderStep.REFUND);
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.REFUNDED);
		assertThat(outcomes()).containsExactly(Outcome.APPROVED);
	}

	@Test
	void cancelsAPixThatWaitsToBePaid() {
		waitingToBePaid();
		answers((call) -> pix(State.CANCELLED));

		this.orderNews.orderCancelled(UUID.randomUUID(), this.order, false);
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.AWAITING_PAYMENT);
		this.providerCalls.makeWaiting(null);

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.CANCELLED);
		assertThat(events()).isEmpty();
	}

	// RN21, RN22: paid while the person was cancelling the order.
	@Test
	void givesBackAPixPaidWhileTheOrderWasBeingCancelled() {
		waitingToBePaid();
		answers((call) -> pix((call.step() == ProviderStep.REFUND) ? State.REFUNDED : State.PAID));

		this.orderNews.orderCancelled(UUID.randomUUID(), this.order, false);
		this.providerCalls.makeWaiting(null);
		confirm(TRANSACTION, Result.APPROVED);

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.REFUNDED);
		assertThat(payment().getRefundLate()).isTrue();
		assertThat(payment().getConfirmations()).extracting(PaymentConfirmation::outcome)
			.containsExactly(PaymentConfirmation.Outcome.LATE_REFUNDED, PaymentConfirmation.Outcome.DUPLICATE_IGNORED);
		assertThat(events()).containsExactly("payment.approved", "refund.completed late");
	}

	// RN15: the order was paid, and then cancelled.
	@ParameterizedTest
	@EnumSource
	void givesBackWhatAPaidOrderPaid(PaymentMethod method) {
		paid(method);
		answers((call) -> charge(method, State.REFUNDED));

		this.orderNews.orderCancelled(UUID.randomUUID(), this.order, true);
		this.orderNews.orderCancelled(UUID.randomUUID(), this.order, true);
		pass(Duration.ofHours(1));

		assertThat(steps()).containsExactly(ProviderStep.CHARGE, ProviderStep.REFUND);
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.REFUNDED);
		assertThat(payment().getRefundLate()).isFalse();
		assertThat(events()).containsExactly("payment.approved", "refund.completed");
	}

	// Nobody has to ask again for money that is owed.
	@Test
	void neverGivesUpOnARefund() {
		paid(PaymentMethod.PIX);
		answers((call) -> {
			throw silence();
		});
		this.orderNews.orderCancelled(UUID.randomUUID(), this.order, true);
		pass(Duration.ofHours(2));
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.APPROVED);

		answers((call) -> pix(State.REFUNDED));
		pass(Duration.ofMinutes(1));

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.REFUNDED);
		assertThat(events()).containsExactly("payment.approved", "refund.completed");
	}

	// RN22: the money came after the end, and goes back by itself.
	@ParameterizedTest
	@EnumSource(names = { "EXPIRED", "CANCELLED" })
	void givesBackAPaymentThatCameLate(PaymentStatus end) {
		waitingToBePaid();
		answers((call) -> pix(State.CANCELLED));
		if (end == PaymentStatus.CANCELLED) {
			this.orderNews.orderCancelled(UUID.randomUUID(), this.order, false);
		}
		pass(Duration.ofMinutes(15));
		assertThat(payment().getStatus()).isEqualTo(end);

		answers((call) -> pix(State.REFUNDED));
		confirm(TRANSACTION, Result.APPROVED);
		confirm(TRANSACTION, Result.APPROVED);
		assertThat(payment().getStatus()).isEqualTo(end);
		pass(Duration.ofHours(1));

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.REFUNDED);
		assertThat(payment().getRefundLate()).isTrue();
		assertThat(steps()).containsExactly(ProviderStep.CHARGE, ProviderStep.CLOSE, ProviderStep.REFUND);
		assertThat(events()).last().isEqualTo("refund.completed late");
	}

	// The service stopped halfway through a call: it is made again, with the same key.
	@Test
	void makesALostCallAgain() {
		requested(PaymentMethod.PIX);
		answers((call) -> {
			throw new IllegalStateException("The service stops here");
		});
		this.providerCalls.makeWaiting(null);
		assertThat(payment().getAttempts()).isEmpty();

		answers((call) -> pix(State.PENDING));
		this.providerCalls.makeWaiting(null);
		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.AWAITING_PROVIDER);
		pass(Duration.ofSeconds(30));

		assertThat(payment().getStatus()).isEqualTo(PaymentStatus.AWAITING_PAYMENT);
	}

	@Test
	void writesDownHowLongAnErrorTook() {
		requested(PaymentMethod.PIX);
		answers((call) -> {
			throw new ProviderNotAnsweringException(Outcome.FAILED, "it answered 500");
		});

		this.providerCalls.makeWaiting(null);

		assertThat(payment().getAttempts()).extracting(ProviderAttempt::outcome, (one) -> one.responseTimeMs() != null)
			.containsExactly(tuple(Outcome.FAILED, true));
	}

	private void requested(PaymentMethod method) {
		this.orderNews.paymentRequested(UUID.randomUUID(), request(method));
	}

	private PaymentRequest request(PaymentMethod method) {
		return new PaymentRequest(this.order, 1042, method, 32880, (method == PaymentMethod.CARD) ? "card_1" : null,
				null);
	}

	private void waitingToBePaid() {
		requested(PaymentMethod.PIX);
		answers((call) -> pix(State.PENDING));
		this.providerCalls.makeWaiting(null);
	}

	private void paid(PaymentMethod method) {
		if (method == PaymentMethod.PIX) {
			waitingToBePaid();
			confirm(TRANSACTION, Result.APPROVED);
		}
		else {
			requested(method);
			answers((call) -> card(State.PAID));
			this.providerCalls.makeWaiting(null);
		}
	}

	private void confirm(String transactionId, Result result) {
		this.confirmations.confirm(payment().getId(), transactionId, result);
	}

	private void answers(Function<ProviderCall, ProviderCharge> answer) {
		willAnswer((invocation) -> answer.apply(invocation.getArgument(0))).given(this.provider).make(any());
	}

	/** Lets the time go by, second by second, as the schedule sees it. */
	private void pass(Duration time) {
		this.providerCalls.makeWaiting(null);
		long left = time.toSeconds();
		while (left > 0) {
			// Straight to the next call, when there is one: an hour has many seconds.
			long next = this.jdbc.sql("""
					SELECT ceil(extract(epoch FROM greatest(next_try_at, busy_until) - ?))::bigint
					FROM payment WHERE step IS NOT NULL
					""").param(this.clock.instant().atOffset(ZoneOffset.UTC)).query(Long.class).optional().orElse(left);
			long jump = Math.clamp(next, 1, left);
			this.clock.advance(Duration.ofSeconds(jump));
			left -= jump;
			this.providerCalls.makeWaiting(null);
		}
	}

	private Payment payment() {
		return this.payments.findOfOrderOrFail(1042);
	}

	private List<Outcome> outcomes() {
		return payment().getAttempts().stream().map(ProviderAttempt::outcome).toList();
	}

	private List<ProviderStep> steps() {
		ArgumentCaptor<ProviderCall> calls = ArgumentCaptor.forClass(ProviderCall.class);
		verify(this.provider, atLeast(1)).make(calls.capture());
		return calls.getAllValues().stream().map(ProviderCall::step).toList();
	}

	private List<String> events() {
		return this.jdbc.sql("""
				SELECT concat_ws(' ', type, payment_state ->> 'declineReason',
				    CASE WHEN payment_state ->> 'late' = 'true' THEN 'late' END)
				FROM outbox_event ORDER BY position
				""").query(String.class).list();
	}

	private Instant inFifteenMinutes() {
		return this.clock.instant().plus(Duration.ofMinutes(15));
	}

	private ProviderCharge charge(PaymentMethod method, State state) {
		return (method == PaymentMethod.PIX) ? pix(state) : card(state);
	}

	private ProviderCharge pix(State state) {
		return new ProviderCharge(state, "ch_1", "PIX-SIMULADO-1", inFifteenMinutes(), null, TRANSACTION);
	}

	private static ProviderCharge card(State state) {
		return new ProviderCharge(state, "ch_1", null, null, "1111", TRANSACTION);
	}

	private static ProviderCharge notCharged() {
		return new ProviderCharge(State.CANCELLED, null, null, null, null, null);
	}

	private static ProviderNotAnsweringException silence() {
		return new ProviderNotAnsweringException(Outcome.TIMED_OUT, "no answer");
	}

}
