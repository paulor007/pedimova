package br.com.pedimova.provider;

import java.util.Optional;
import java.util.UUID;

import br.com.pedimova.provider.Charge.Method;
import br.com.pedimova.provider.Charge.Refusal;
import br.com.pedimova.provider.Charge.Status;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The charges. Every change may be asked again, and the second time finds the first one
 * done. A cancellation holds even for a reference nobody charged yet: whoever lost the
 * answer to a charge cancels it and knows that none is left, nor will come later.
 */
@Service
@Transactional
class Charges {

	private static final String COLUMNS = "reference, id, method, amount_cents, status, pix_code, expires_at, "
			+ "card_last_digits, refusal, transaction_id";

	private final JdbcClient jdbcClient;

	Charges(JdbcClient jdbcClient) {
		this.jdbcClient = jdbcClient;
	}

	/**
	 * Makes the charge, or finds it made.
	 * @param refuseCards whether no card is good now, as a session of the lab may ask
	 */
	Charge make(UUID reference, ChargeRequest request, boolean refuseCards) {
		Optional<Charge> made = toChange(reference);
		if (made.isEmpty()) {
			return (request.method() == Method.PIX) ? pix(reference, request) : card(reference, request, refuseCards);
		}
		Charge charge = made.get();
		if (charge.id() != null && !charge.isFor(request)) {
			throw new ChargeRefusedException(HttpStatus.UNPROCESSABLE_CONTENT,
					"This reference already belongs to another charge");
		}
		return charge;
	}

	@Transactional(readOnly = true)
	Charge find(UUID reference) {
		return byReference(reference).orElseThrow(Charges::unknown);
	}

	/**
	 * Nobody can pay it after this. One already paid stays paid, and the answer says so.
	 */
	Charge cancel(UUID reference) {
		Optional<Charge> charge = toChange(reference);
		if (charge.isEmpty()) {
			this.jdbcClient.sql("INSERT INTO charge (reference, status) VALUES (?, 'CANCELLED')")
				.param(reference)
				.update();
		}
		else if (charge.get().status() == Status.PENDING) {
			moveTo(reference, Status.CANCELLED);
		}
		return find(reference);
	}

	/** Gives all the money back, once. */
	Charge refund(UUID reference) {
		Charge charge = toChange(reference).orElseThrow(Charges::unknown);
		if (charge.status() == Status.PAID) {
			moveTo(reference, Status.REFUNDED);
		}
		else if (charge.status() != Status.REFUNDED) {
			throw new ChargeRefusedException(HttpStatus.CONFLICT, "Only a paid charge can be refunded");
		}
		return find(reference);
	}

	/**
	 * The person pays the PIX, or refuses it, and the confirmation goes to who charged.
	 * @param late whether the payment gets through even with the charge cancelled or out
	 * of its time, as it happens between banks (RN22)
	 */
	Charge pay(UUID reference, boolean approved, boolean late) {
		Charge charge = toChange(reference).orElseThrow(Charges::unknown);
		boolean open = charge.status() == Status.PENDING && isInTime(reference);
		boolean closed = charge.id() != null
				&& (charge.status() == Status.CANCELLED || (charge.status() == Status.PENDING && !open));
		if (charge.method() != Method.PIX || !(open || (late && approved && closed))) {
			throw new ChargeRefusedException(HttpStatus.CONFLICT, "This charge is not waiting for a payment");
		}
		String transaction = "tx_" + word();
		this.jdbcClient.sql("""
				UPDATE charge SET status = ?, refusal = ?, transaction_id = ?, updated_at = now() WHERE reference = ?
				""")
			.params(approved ? Status.PAID.name() : Status.DECLINED.name(),
					approved ? null : Refusal.REFUSED_BY_CUSTOMER.name(), transaction, reference)
			.update();
		confirm(reference, transaction, approved ? "APPROVED" : "DECLINED");
		return find(reference);
	}

	/** Sends the confirmation once more, as a provider in doubt does (RN13). */
	Charge confirmAgain(UUID reference) {
		Charge charge = toChange(reference).orElseThrow(Charges::unknown);
		if (charge.method() != Method.PIX || charge.transactionId() == null) {
			throw new ChargeRefusedException(HttpStatus.CONFLICT, "There is no confirmation to send again");
		}
		confirm(reference, charge.transactionId(), (charge.status() == Status.DECLINED) ? "DECLINED" : "APPROVED");
		return charge;
	}

	private Charge pix(UUID reference, ChargeRequest request) {
		this.jdbcClient.sql("""
				INSERT INTO charge (reference, id, method, amount_cents, status, pix_code, expires_at)
				VALUES (?, ?, 'PIX', ?, 'PENDING', ?, now() + make_interval(secs => ?))
				""")
			// Says what it is, so that nobody takes it for a code a bank would accept.
			.params(reference, "ch_" + word(), request.amountCents(), "PIX-SIMULADO-PEDIMOVA-" + word().toUpperCase(),
					request.validity())
			.update();
		return find(reference);
	}

	// A card is answered at once.
	private Charge card(UUID reference, ChargeRequest request, boolean refused) {
		Optional<CardToken> card = this.jdbcClient.sql("""
				UPDATE card_token SET used_by = ? WHERE token = ? AND used_by IS NULL
				RETURNING last_digits, refusal
				""").params(reference, request.cardToken()).query(CardToken.class).optional();
		Refusal refusal = card.isEmpty() ? Refusal.INVALID_CARD : card.get().refusal();
		if (refusal == null && refused) {
			refusal = Refusal.REFUSED_BY_ISSUER;
		}
		this.jdbcClient
			.sql("""
					INSERT INTO charge (reference, id, method, amount_cents, status, card_last_digits, refusal, transaction_id)
					VALUES (?, ?, 'CARD', ?, ?, ?, ?, ?)
					""")
			.params(reference, "ch_" + word(), request.amountCents(),
					(refusal != null) ? Status.DECLINED.name() : Status.PAID.name(),
					card.map(CardToken::lastDigits).orElse(null), (refusal != null) ? refusal.name() : null,
					"tx_" + word())
			.update();
		return find(reference);
	}

	private void confirm(UUID reference, String transaction, String result) {
		this.jdbcClient.sql("INSERT INTO confirmation (reference, transaction_id, result) VALUES (?, ?, ?)")
			.params(reference, transaction, result)
			.update();
	}

	private void moveTo(UUID reference, Status status) {
		this.jdbcClient.sql("UPDATE charge SET status = ?, updated_at = now() WHERE reference = ?")
			.params(status.name(), reference)
			.update();
	}

	// One change at a time for each reference, also when it has no row yet.
	private Optional<Charge> toChange(UUID reference) {
		this.jdbcClient.sql("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))")
			.param(reference.toString())
			.query()
			.listOfRows();
		return byReference(reference);
	}

	private Optional<Charge> byReference(UUID reference) {
		return this.jdbcClient.sql("SELECT " + COLUMNS + " FROM charge WHERE reference = ?")
			.param(reference)
			.query(Charge.class)
			.optional();
	}

	private boolean isInTime(UUID reference) {
		return this.jdbcClient.sql("SELECT expires_at > now() FROM charge WHERE reference = ?")
			.param(reference)
			.query(Boolean.class)
			.single();
	}

	private static ChargeRefusedException unknown() {
		return new ChargeRefusedException(HttpStatus.NOT_FOUND, "There is no charge with this reference");
	}

	private static String word() {
		return UUID.randomUUID().toString().replace("-", "");
	}

	private record CardToken(String lastDigits, Refusal refusal) {

	}

}
