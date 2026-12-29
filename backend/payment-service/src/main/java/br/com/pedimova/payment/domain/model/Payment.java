package br.com.pedimova.payment.domain.model;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

import br.com.pedimova.payment.domain.exception.ConfirmationNotExpectedException;
import br.com.pedimova.payment.domain.model.PaymentConfirmation.Result;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import org.hibernate.Hibernate;

/**
 * The payment of an order (RF18 to RF22). It has one charge at the provider, known there
 * by the id of the payment, and it says what is left to do with it: the calls are made
 * outside, one at a time, and their answers come back here. What the provider says of the
 * money always wins (RN21).
 */
@Entity
@Table(name = "payment")
public class Payment {

	/** The pauses between two tries grow up to this one. */
	static final Duration LONGEST_PAUSE = Duration.ofSeconds(60);

	@Id
	private UUID id;

	private UUID orderId;

	private long orderNumber;

	@Enumerated(EnumType.STRING)
	private PaymentMethod method;

	private long amountCents;

	@Enumerated(EnumType.STRING)
	private PaymentStatus status;

	@Enumerated(EnumType.STRING)
	private DeclineReason declineReason;

	private String cardToken;

	private String chargeId;

	private String pixCode;

	private Instant expiresAt;

	private String cardLastDigits;

	private Instant orderCancelledAt;

	private boolean orderWasPaid;

	private Instant refundedAt;

	private Boolean refundLate;

	private String labSession;

	@Enumerated(EnumType.STRING)
	private ProviderStep step;

	private Instant nextTryAt;

	private int tries;

	private Instant busyUntil;

	// The table takes it from the transaction that writes the row.
	@Column(insertable = false, updatable = false)
	private String traceParent;

	@ElementCollection
	@CollectionTable(name = "payment_attempt", joinColumns = @JoinColumn(name = "payment_id"))
	@OrderColumn(name = "line")
	private List<ProviderAttempt> attempts = new ArrayList<>();

	@ElementCollection
	@CollectionTable(name = "payment_confirmation", joinColumns = @JoinColumn(name = "payment_id"))
	@OrderColumn(name = "line")
	private List<PaymentConfirmation> confirmations = new ArrayList<>();

	private Instant createdAt;

	private Instant updatedAt;

	// JPA builds the object empty and then fills its fields from the row.
	protected Payment() {
	}

	/** A payment that waits for the provider, which is not called yet (RN19). */
	public Payment(PaymentRequest request, Instant now) {
		this.id = UUID.randomUUID();
		this.orderId = request.orderId();
		this.orderNumber = request.orderNumber();
		this.method = request.method();
		this.amountCents = request.amountCents();
		this.cardToken = (request.method() == PaymentMethod.CARD) ? request.cardToken() : null;
		this.labSession = request.labSession();
		this.status = PaymentStatus.AWAITING_PROVIDER;
		this.createdAt = now;
		this.updatedAt = now;
		plan(ProviderStep.CHARGE, now);
	}

	/**
	 * The order was cancelled (RF22). What was paid goes back; a charge that waits is
	 * closed at the provider first (RN21).
	 * @param wasPaid whether the order was already paid when it was cancelled
	 */
	public void orderCancelled(boolean wasPaid, Instant now) {
		if (this.orderCancelledAt != null) {
			return;
		}
		this.orderCancelledAt = now;
		this.orderWasPaid = wasPaid;
		switch (this.status) {
			case AWAITING_PROVIDER -> {
				boolean mayBeCharged = this.busyUntil != null || this.attempts.stream()
					.anyMatch((attempt) -> attempt.outcome() != ProviderAttempt.Outcome.NOT_SENT);
				end(PaymentStatus.CANCELLED, now);
				if (mayBeCharged) {
					plan(ProviderStep.CLOSE, now);
				}
			}
			case AWAITING_PAYMENT -> plan(ProviderStep.CLOSE, now);
			case APPROVED -> plan(ProviderStep.REFUND, now);
			default -> {
				// Nothing was paid, or it already went back: nothing left to undo.
			}
		}
	}

	/**
	 * Takes the next call, which nobody else makes for a while.
	 * @param limit for how long; after that the call counts as lost
	 */
	public ProviderCall begin(Instant now, Duration limit) {
		this.busyUntil = now.plus(limit);
		return new ProviderCall(this.id, this.step, this.method, this.amountCents, this.cardToken, this.traceParent,
				this.labSession);
	}

	/** The provider answered the call. */
	public void answered(ProviderStep asked, ProviderCharge charge, int responseTimeMs, Instant now) {
		this.busyUntil = null;
		if (asked == ProviderStep.CHARGE) {
			recordAnswer(charge, responseTimeMs, now);
		}
		// Something changed while the call was on its way, such as the order being
		// cancelled: the call planned since then finds the charge as it is.
		if (this.step != asked) {
			return;
		}
		switch (asked) {
			case CHARGE -> charged(charge, now);
			case CLOSE -> closed(charge, now);
			case REFUND -> refunded(charge, now);
		}
	}

	/**
	 * No good answer came, and the call will be made again after a longer and longer
	 * pause.
	 * @param deadline until when a charge is tried (RN20); the other calls have none
	 */
	public void notAnswered(ProviderStep asked, ProviderAttempt.Outcome outcome, Integer responseTimeMs, Instant now,
			Instant deadline) {
		this.busyUntil = null;
		if (asked == ProviderStep.CHARGE) {
			this.attempts.add(new ProviderAttempt(now, outcome, responseTimeMs));
			this.updatedAt = now;
		}
		if (this.step != asked) {
			return;
		}
		Duration pause = Duration.ofSeconds(1L << Math.min(this.tries, 6));
		this.tries++;
		this.nextTryAt = now.plus((pause.compareTo(LONGEST_PAUSE) < 0) ? pause : LONGEST_PAUSE);
		if (asked == ProviderStep.CHARGE && !this.nextTryAt.isBefore(deadline)) {
			plan(ProviderStep.CLOSE, deadline.isBefore(now) ? now : deadline);
		}
		// The deadline passed and not even the cancellation has an answer. The order
		// waits no longer; the cancellation goes on, for a charge may have been made.
		if (asked == ProviderStep.CLOSE && this.status == PaymentStatus.AWAITING_PROVIDER) {
			Instant again = this.nextTryAt;
			decline(DeclineReason.PROVIDER_UNAVAILABLE, now);
			plan(ProviderStep.CLOSE, again);
		}
	}

	/**
	 * The provider says that the PIX was paid or refused (RF20). The same transaction is
	 * written down every time and counts once (RN13).
	 * @throws ConfirmationNotExpectedException when the payment waits for none
	 */
	public void confirmed(String transactionId, Result result, Instant now) {
		if (this.confirmations.stream().anyMatch((known) -> known.transactionId().equals(transactionId))) {
			confirm(transactionId, result, PaymentConfirmation.Outcome.DUPLICATE_IGNORED, now);
		}
		else if (this.status == PaymentStatus.AWAITING_PAYMENT) {
			if (result == Result.APPROVED) {
				approve(transactionId, now);
			}
			else {
				refuse(transactionId, now);
			}
		}
		else if ((this.status == PaymentStatus.EXPIRED || this.status == PaymentStatus.CANCELLED)
				&& this.chargeId != null && result == Result.APPROVED) {
			giveBackLatePayment(transactionId, now);
		}
		else {
			throw new ConfirmationNotExpectedException(this.id, this.status);
		}
	}

	private void recordAnswer(ProviderCharge charge, int responseTimeMs, Instant now) {
		if (charge.state() == ProviderCharge.State.CANCELLED) {
			return;
		}
		ProviderAttempt.Outcome outcome = ProviderAttempt.Outcome.CREATED;
		if (this.method == PaymentMethod.CARD) {
			outcome = (charge.state() == ProviderCharge.State.DECLINED) ? ProviderAttempt.Outcome.DECLINED
					: ProviderAttempt.Outcome.APPROVED;
		}
		this.attempts.add(new ProviderAttempt(now, outcome, responseTimeMs));
		this.updatedAt = now;
	}

	private void charged(ProviderCharge charge, Instant now) {
		switch (charge.state()) {
			case PENDING -> {
				adopt(charge);
				move(PaymentStatus.AWAITING_PAYMENT, now);
				// Nothing else to do until the deadline (RN10).
				plan(ProviderStep.CLOSE, charge.expiresAt());
			}
			case PAID -> {
				adopt(charge);
				approve(charge.transactionId(), now);
			}
			case DECLINED -> {
				adopt(charge);
				refuse(charge.transactionId(), now);
			}
			// Cancelled there before it was ever made: no charge will come of it.
			case CANCELLED -> decline(DeclineReason.PROVIDER_UNAVAILABLE, now);
			case REFUNDED -> throw unexpected(charge);
		}
	}

	private void closed(ProviderCharge charge, Instant now) {
		boolean waiting = this.status == PaymentStatus.AWAITING_PROVIDER
				|| this.status == PaymentStatus.AWAITING_PAYMENT;
		switch (charge.state()) {
			// Nobody can pay it any more.
			case CANCELLED -> {
				if (this.status == PaymentStatus.AWAITING_PROVIDER) {
					decline(DeclineReason.PROVIDER_UNAVAILABLE, now);
				}
				else if (this.status == PaymentStatus.AWAITING_PAYMENT) {
					end((this.orderCancelledAt != null) ? PaymentStatus.CANCELLED : PaymentStatus.EXPIRED, now);
				}
				else {
					planNothing();
				}
			}
			case PAID -> {
				adopt(charge);
				if (waiting) {
					approve(charge.transactionId(), now);
				}
				else {
					giveBackLatePayment(charge.transactionId(), now);
				}
			}
			case DECLINED -> {
				if (waiting) {
					adopt(charge);
					refuse(charge.transactionId(), now);
				}
				else {
					planNothing();
				}
			}
			case PENDING, REFUNDED -> throw unexpected(charge);
		}
	}

	private void refunded(ProviderCharge charge, Instant now) {
		if (charge.state() != ProviderCharge.State.REFUNDED) {
			throw unexpected(charge);
		}
		end(PaymentStatus.REFUNDED, now);
		this.refundedAt = now;
		this.refundLate = !this.orderWasPaid;
	}

	// The money is here. For an order already cancelled it only passes through (RN22).
	private void approve(String transactionId, Instant now) {
		boolean late = this.orderCancelledAt != null;
		confirm(transactionId, Result.APPROVED,
				late ? PaymentConfirmation.Outcome.LATE_REFUNDED : PaymentConfirmation.Outcome.PROCESSED, now);
		end(PaymentStatus.APPROVED, now);
		if (late) {
			plan(ProviderStep.REFUND, now);
		}
	}

	private void giveBackLatePayment(String transactionId, Instant now) {
		confirm(transactionId, Result.APPROVED, PaymentConfirmation.Outcome.LATE_REFUNDED, now);
		plan(ProviderStep.REFUND, now);
	}

	private void refuse(String transactionId, Instant now) {
		confirm(transactionId, Result.DECLINED, PaymentConfirmation.Outcome.PROCESSED, now);
		decline(DeclineReason.REFUSED, now);
	}

	// Only a PIX is confirmed: a card has its answer at once, in the attempt.
	private void confirm(String transactionId, Result result, PaymentConfirmation.Outcome outcome, Instant now) {
		if (this.method == PaymentMethod.PIX) {
			this.confirmations.add(new PaymentConfirmation(now, transactionId, result, outcome));
			this.updatedAt = now;
		}
	}

	private void decline(DeclineReason reason, Instant now) {
		this.declineReason = reason;
		end(PaymentStatus.DECLINED, now);
	}

	private void adopt(ProviderCharge charge) {
		this.chargeId = charge.id();
		this.pixCode = charge.pixCode();
		this.expiresAt = charge.expiresAt();
		this.cardLastDigits = charge.cardLastDigits();
	}

	private void end(PaymentStatus last, Instant now) {
		move(last, now);
		planNothing();
	}

	private void move(PaymentStatus next, Instant now) {
		this.status = next;
		this.updatedAt = now;
		this.cardToken = null;
	}

	private void plan(ProviderStep next, Instant when) {
		this.step = next;
		this.nextTryAt = when;
		this.tries = 0;
	}

	private void planNothing() {
		this.step = null;
		this.nextTryAt = null;
		this.tries = 0;
	}

	private IllegalStateException unexpected(ProviderCharge charge) {
		return new IllegalStateException("The charge of payment " + this.id + " is " + charge.state()
				+ " at the provider, while here it is " + this.status);
	}

	/** Reads the attempts and the confirmations, for who uses them after. */
	public Payment whole() {
		Hibernate.initialize(this.attempts);
		Hibernate.initialize(this.confirmations);
		return this;
	}

	public UUID getId() {
		return this.id;
	}

	/** The id people see, such as pay_3c91e0. */
	public String getShortId() {
		return "pay_" + this.id.toString().substring(0, 6);
	}

	public UUID getOrderId() {
		return this.orderId;
	}

	public long getOrderNumber() {
		return this.orderNumber;
	}

	public PaymentMethod getMethod() {
		return this.method;
	}

	public long getAmountCents() {
		return this.amountCents;
	}

	public PaymentStatus getStatus() {
		return this.status;
	}

	/** Why it was declined; null when it was not. */
	public DeclineReason getDeclineReason() {
		return this.declineReason;
	}

	/** The name of the charge at the provider; null while there is none. */
	public String getChargeId() {
		return this.chargeId;
	}

	/** What the person copies to pay; only in a PIX. */
	public String getPixCode() {
		return this.pixCode;
	}

	/** Until when the PIX may be paid. */
	public Instant getExpiresAt() {
		return this.expiresAt;
	}

	/** The end of the number of the card, for people to know it by. */
	public String getCardLastDigits() {
		return this.cardLastDigits;
	}

	/** When the money went back; null when it did not. */
	public Instant getRefundedAt() {
		return this.refundedAt;
	}

	/** Whether what went back had come after the end of the order (RN22). */
	public Boolean getRefundLate() {
		return this.refundLate;
	}

	/** What is left to do at the provider; null when nothing is. */
	public ProviderStep getStep() {
		return this.step;
	}

	/** When the next call to the provider is; null when there is none. */
	public Instant getNextTryAt() {
		return this.nextTryAt;
	}

	/** Each time the provider was asked for the charge, the first one first. */
	public List<ProviderAttempt> getAttempts() {
		return Collections.unmodifiableList(this.attempts);
	}

	/** Each confirmation that came, the first one first. */
	public List<PaymentConfirmation> getConfirmations() {
		return Collections.unmodifiableList(this.confirmations);
	}

	/** The session of the lab its order was created in (RN27); null for nearly all. */
	public String getLabSession() {
		return this.labSession;
	}

	public Instant getCreatedAt() {
		return this.createdAt;
	}

	public Instant getUpdatedAt() {
		return this.updatedAt;
	}

}
