package br.com.pedimova.payment.infrastructure.provider;

import java.time.Duration;
import java.util.Optional;

import br.com.pedimova.payment.domain.exception.ProviderNotAnsweringException;
import br.com.pedimova.payment.domain.model.ProviderAttempt;
import br.com.pedimova.payment.domain.model.ProviderCall;
import br.com.pedimova.payment.domain.model.ProviderCharge;
import br.com.pedimova.payment.domain.service.Provider;
import br.com.pedimova.payment.domain.service.ProviderCallService;
import br.com.pedimova.payment.infrastructure.messaging.OutboxTrace;
import io.opentelemetry.context.Scope;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.stereotype.Component;

/**
 * Makes the calls that wait: charges, cancellations and refunds (ADR 0025). Each one goes
 * in the trace of the request that started its payment (ADR 0024).
 */
@Component
class ProviderCalls {

	private static final Logger logger = LoggerFactory.getLogger(ProviderCalls.class);

	private final ProviderCallService providerCallService;

	private final Provider provider;

	private final OutboxTrace outboxTrace;

	ProviderCalls(ProviderCallService providerCallService, Provider provider, OutboxTrace outboxTrace) {
		this.providerCallService = providerCallService;
		this.provider = provider;
		this.outboxTrace = outboxTrace;
	}

	/**
	 * Makes every call whose time has come. One that fails waits for its next time.
	 * @param labSession the session of the lab to call for; null for the shop
	 */
	void makeWaiting(String labSession) {
		for (Optional<ProviderCall> next = this.providerCallService.next(labSession); next
			.isPresent(); next = this.providerCallService.next(labSession)) {
			ProviderCall call = next.get();
			try (Scope trace = this.outboxTrace.of(call.traceParent(), call.labSession())) {
				make(call);
			}
			catch (RuntimeException ex) {
				// The call counts as lost and is made again after its limit. The next
				// one may still work.
				logger.error("What came of the call {} was not written down", call, ex);
			}
		}
	}

	private void make(ProviderCall call) {
		long start = System.nanoTime();
		ProviderCharge charge;
		try {
			charge = this.provider.make(call);
		}
		catch (ProviderNotAnsweringException ex) {
			logger.warn("The call {} is made again later: {}", call, ex.getMessage());
			boolean answered = ex.getOutcome() == ProviderAttempt.Outcome.FAILED;
			this.providerCallService.notAnswered(call, ex.getOutcome(), answered ? millisecondsSince(start) : null);
			return;
		}
		this.providerCallService.answered(call, charge, millisecondsSince(start));
	}

	private static int millisecondsSince(long start) {
		return Math.toIntExact(Duration.ofNanos(System.nanoTime() - start).toMillis());
	}

}
