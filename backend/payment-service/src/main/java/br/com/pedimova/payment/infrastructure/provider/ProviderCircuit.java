package br.com.pedimova.payment.infrastructure.provider;

import java.time.Duration;
import java.util.function.Supplier;

import br.com.pedimova.payment.domain.exception.ProviderNotAnsweringException;
import br.com.pedimova.payment.domain.model.ProviderAttempt;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * When this service stops calling the provider (ADR 0025). After half of the last ten
 * calls got no good answer, the circuit opens and for ten seconds nothing is sent: each
 * call that hangs would hold the ones behind it for all of its time limit. Two calls then
 * try it again. The one that was not made is made later, as any other that failed.
 */
class ProviderCircuit {

	private static final Logger logger = LoggerFactory.getLogger(ProviderCircuit.class);

	private final CircuitBreaker circuitBreaker;

	ProviderCircuit() {
		this.circuitBreaker = CircuitBreaker.of("provider",
				CircuitBreakerConfig.custom()
					.slidingWindowSize(10)
					.minimumNumberOfCalls(5)
					.failureRateThreshold(50)
					.waitDurationInOpenState(Duration.ofSeconds(10))
					.permittedNumberOfCallsInHalfOpenState(2)
					.recordExceptions(ProviderNotAnsweringException.class)
					.build());
		this.circuitBreaker.getEventPublisher()
			.onStateTransition(
					(event) -> logger.warn("The circuit of the payment provider: {}", event.getStateTransition()));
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

}
