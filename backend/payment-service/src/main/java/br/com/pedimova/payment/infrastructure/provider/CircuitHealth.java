package br.com.pedimova.payment.infrastructure.provider;

import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.stereotype.Component;

/**
 * Shows the circuits in the health of the service, in /actuator/health/circuits, where
 * the ops service reads it (ADR 0034). An open circuit does not make this service
 * unhealthy: it is the other side that does not answer.
 */
@Component("circuitBreakers")
class CircuitHealth implements HealthIndicator {

	private final ProviderCircuits circuits;

	CircuitHealth(ProviderCircuits circuits) {
		this.circuits = circuits;
	}

	@Override
	public Health health() {
		return Health.up().withDetail("circuits", this.circuits.readings()).build();
	}

}
