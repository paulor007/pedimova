package br.com.pedimova.payment.infrastructure.provider;

import java.util.List;

import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.stereotype.Component;

/**
 * Shows the circuit in the health of the service, in /actuator/health/circuits, where the
 * ops service reads it (ADR 0034). An open circuit does not make this service unhealthy:
 * it is the other side that does not answer.
 */
@Component("circuitBreakers")
class CircuitHealth implements HealthIndicator {

	private final ProviderCircuit circuit;

	CircuitHealth(ProviderCircuit circuit) {
		this.circuit = circuit;
	}

	@Override
	public Health health() {
		return Health.up().withDetail("circuits", List.of(this.circuit.reading())).build();
	}

}
