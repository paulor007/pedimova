package br.com.pedimova.order.infrastructure.masterdata;

import java.time.Duration;
import java.util.function.Supplier;

import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import io.github.resilience4j.core.IntervalFunction;
import io.github.resilience4j.retry.Retry;
import io.github.resilience4j.retry.RetryConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.stereotype.Component;

/**
 * How this service insists on a call to the masterdata service, and when it stops (ADR
 * 0022). A call without an answer is made again after 200 and 400 ms: a moment of trouble
 * passes unnoticed. When half of the last ten got none, the circuit opens and for ten
 * seconds nothing is called: whoever is waiting hears at once, and the other service has
 * time to come back. Two calls then try it again.
 *
 * <p>
 * Each call has its own time limit (application.properties). At the worst, the three of
 * them and the pauses end before the 10 seconds the gateway waits.
 */
@Component
class MasterdataCalls {

	private static final Logger logger = LoggerFactory.getLogger(MasterdataCalls.class);

	private final CircuitBreaker circuitBreaker;

	private final Retry retry;

	MasterdataCalls() {
		this.circuitBreaker = CircuitBreaker.of("masterdata",
				CircuitBreakerConfig.custom()
					.slidingWindowSize(10)
					.minimumNumberOfCalls(5)
					.failureRateThreshold(50)
					.waitDurationInOpenState(Duration.ofSeconds(10))
					.permittedNumberOfCallsInHalfOpenState(2)
					// By itself, so that who looks at the circuit sees it as it is.
					.automaticTransitionFromOpenToHalfOpenEnabled(true)
					.recordExceptions(NoAnswerException.class)
					.build());
		this.retry = Retry.of("masterdata",
				RetryConfig.custom()
					.maxAttempts(3)
					.intervalFunction(IntervalFunction.ofExponentialBackoff(Duration.ofMillis(200), 2))
					.retryExceptions(NoAnswerException.class)
					.build());
		this.circuitBreaker.getEventPublisher()
			.onStateTransition(
					(event) -> logger.warn("The circuit of the masterdata service: {}", event.getStateTransition()));
	}

	/**
	 * Makes the call, more than once if need be.
	 * @throws NoAnswerException when the last one had no answer either
	 * @throws CallNotPermittedException when the circuit is open
	 */
	<T> T make(Supplier<T> call) {
		return Retry.decorateSupplier(this.retry, CircuitBreaker.decorateSupplier(this.circuitBreaker, call)).get();
	}

	/** How the circuit is now, for the monitoring of the platform. */
	Reading reading() {
		CircuitBreaker.Metrics last = this.circuitBreaker.getMetrics();
		return new Reading("masterdata-service", this.circuitBreaker.getState().name(), last.getNumberOfBufferedCalls(),
				last.getNumberOfFailedCalls());
	}

	/**
	 * The circuit as a person follows it.
	 *
	 * @param destination the program on the other side
	 * @param state CLOSED, HALF_OPEN or OPEN
	 * @param calls the last calls it judges by, ten at most
	 * @param failures those of them without an answer
	 */
	record Reading(String destination, String state, int calls, int failures) {
	}

	/**
	 * The other service did not answer, or said that it cannot now: the call is worth
	 * making again.
	 */
	static class NoAnswerException extends RuntimeException {

		NoAnswerException(String message, Throwable cause) {
			super(message, cause);
		}

	}

}
