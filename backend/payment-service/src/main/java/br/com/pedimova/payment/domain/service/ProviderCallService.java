package br.com.pedimova.payment.domain.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import br.com.pedimova.payment.domain.model.Payment;
import br.com.pedimova.payment.domain.model.ProviderAttempt;
import br.com.pedimova.payment.domain.model.ProviderCall;
import br.com.pedimova.payment.domain.model.ProviderCharge;
import br.com.pedimova.payment.domain.repository.PaymentRepository;

import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Gives out the calls to make to the provider and takes in what came of each one. The
 * call itself is made between the two, with no transaction open.
 */
@Service
@Transactional
public class ProviderCallService {

	/**
	 * After this a call counts as lost and is made again. Well above the time limit of a
	 * call, so that no two are ever on their way for the same payment.
	 */
	static final Duration CALL_LIMIT = Duration.ofSeconds(30);

	private final PaymentRepository paymentRepository;

	private final PaymentProperties properties;

	private final Clock clock;

	ProviderCallService(PaymentRepository paymentRepository, PaymentProperties properties, Clock clock) {
		this.paymentRepository = paymentRepository;
		this.properties = properties;
		this.clock = clock;
	}

	/**
	 * The next call whose time has come, or empty when there is none.
	 * @param labSession the session of the lab to call for; null for the shop, which
	 * never waits for the lab (RN28)
	 */
	public Optional<ProviderCall> next(String labSession) {
		Instant now = this.clock.instant();
		return this.paymentRepository.findWaitingToChange(labSession, now, Limit.of(1))
			.stream()
			.findFirst()
			.map((payment) -> payment.begin(now, CALL_LIMIT));
	}

	/**
	 * The sessions of the lab with calls to make, the one that waits the longest first.
	 */
	@Transactional(readOnly = true)
	public List<String> labSessionsWaiting(int most) {
		return this.paymentRepository.findLabSessionsWaiting(this.clock.instant(), Limit.of(most));
	}

	/** The provider answered. */
	public void answered(ProviderCall call, ProviderCharge charge, int responseTimeMs) {
		toChange(call).answered(call.step(), charge, responseTimeMs, this.clock.instant());
	}

	/** No good answer came. */
	public void notAnswered(ProviderCall call, ProviderAttempt.Outcome outcome, Integer responseTimeMs) {
		Payment payment = toChange(call);
		payment.notAnswered(call.step(), outcome, responseTimeMs, this.clock.instant(),
				payment.getCreatedAt().plus(this.properties.chargeDeadline()));
	}

	private Payment toChange(ProviderCall call) {
		return this.paymentRepository.findByIdToChange(call.paymentId()).orElseThrow();
	}

}
