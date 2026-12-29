package br.com.pedimova.payment.infrastructure.provider;

import java.time.Duration;
import java.util.function.Supplier;

import br.com.pedimova.payment.domain.exception.ProviderNotAnsweringException;
import br.com.pedimova.payment.domain.model.ProviderAttempt;
import com.fasterxml.jackson.annotation.JsonInclude;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * When this service stops calling the provider (ADR 0025). After half of the last ten
 * calls got no good answer, the circuit opens and for ten seconds nothing is sent: each
 * call that hangs would hold the ones behind it for all of its time limit. Two calls then
 * try it again. The one that was not made is made later, as any other that failed. There
 * is one for the shop and one for each session of the lab (ProviderCircuits).
 */
class ProviderCircuit {

	private static final Logger logger = LoggerFactory.getLogger(ProviderCircuit.class);

	private final CircuitBreaker circuitBreaker;

	private final String session;

	ProviderCircuit(String session) {
		this.session = session;
		this.circuitBreaker = CircuitBreaker.of("provider",
				CircuitBreakerConfig.custom()
					.slidingWindowSize(10)
					.minimumNumberOfCalls(5)
					.failureRateThreshold(50)
					.waitDurationInOpenState(Duration.ofSeconds(10))
					.permittedNumberOfCallsInHalfOpenState(2)
					// By itself, so that who looks at the circuit sees it as it is.
					.automaticTransitionFromOpenToHalfOpenEnabled(true)
					.recordExceptions(ProviderNotAnsweringException.class)
					.build());
		this.circuitBreaker.getEventPublisher()
			.onStateTransition((event) -> logger.warn("The circuit of the payment provider, {}: {}",
					(session != null) ? "session " + session : "for the shop", event.getStateTransition()));
	}

	/**
	 * Makes the call, unless the provider has been failing.
	 */
	<T> T make(Supplier<T> call) {
		try {
			return this.circuitBreaker.executeSupplier(call);
		}
		catch (CallNotPermittedException ex) {
			throw new ProviderNotAnsweringException(ProviderAttempt.Outcome.NOT_SENT, "the circuit is open");
		}
	}

	/** How the circuit is now, for the monitoring of the platform. */
	Reading reading() {
		CircuitBreaker.Metrics last = this.circuitBreaker.getMetrics();
		return new Reading("payment-provider", this.session, this.circuitBreaker.getState().name(),
				last.getNumberOfBufferedCalls(), last.getNumberOfFailedCalls());
	}

	/**
	 * The circuit as a person follows it.
	 *
	 * @param destination the program on the other side
	 * @param session the session of the lab it is of; left out for the one of the shop
	 * @param state CLOSED, HALF_OPEN or OPEN
	 * @param calls the last calls it judges by, ten at most
	 * @param failures those of them without a good answer
	 */
	record Reading(String destination, @JsonInclude(JsonInclude.Include.NON_NULL) String session, String state,
			int calls, int failures) {
	}

}
