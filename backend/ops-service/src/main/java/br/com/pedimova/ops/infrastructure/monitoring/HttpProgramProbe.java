package br.com.pedimova.ops.infrastructure.monitoring;

import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Optional;

import br.com.pedimova.ops.domain.model.Circuit;
import br.com.pedimova.ops.domain.model.PlatformProgram;
import br.com.pedimova.ops.domain.service.ProgramProbe;
import tools.jackson.databind.JsonNode;

import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Asks each program over HTTP, on the health routes that Docker uses too. They need no
 * token and no gateway opens them.
 */
@Component
class HttpProgramProbe implements ProgramProbe {

	private final RestClient monitoringClient;

	private final MonitoringProperties properties;

	HttpProgramProbe(RestClient monitoringClient, MonitoringProperties properties) {
		this.monitoringClient = monitoringClient;
		this.properties = properties;
	}

	@Override
	public Optional<Duration> answerTimeOf(PlatformProgram program) {
		long start = System.nanoTime();
		return ask(program, "/actuator/health/readiness")
			.filter((health) -> "UP".equals(health.path("status").asString("")))
			.map((health) -> Duration.ofNanos(System.nanoTime() - start));
	}

	@Override
	public Optional<List<Circuit>> circuitsOf(PlatformProgram program) {
		return ask(program, "/actuator/health/circuits")
			.map((health) -> health.path("components").path("circuitBreakers").path("details").path("circuits"))
			.filter(JsonNode::isArray)
			.map((circuits) -> circuits.valueStream().flatMap((circuit) -> read(program, circuit).stream()).toList());
	}

	private static Optional<Circuit> read(PlatformProgram origin, JsonNode circuit) {
		return PlatformProgram.named(circuit.path("destination").asString(""))
			.map((destination) -> new Circuit(origin, destination, circuit.path("session").asString(null),
					stateOf(circuit.path("state").asString("")), circuit.path("calls").asInt(0),
					circuit.path("failures").asInt(0)));
	}

	private static Circuit.State stateOf(String name) {
		try {
			return Circuit.State.valueOf(name);
		}
		catch (IllegalArgumentException ex) {
			return null;
		}
	}

	// No answer, an answer that is an error and one that is not JSON are the same here:
	// the program did not say how it is.
	private Optional<JsonNode> ask(PlatformProgram program, String route) {
		URI address = this.properties.programs().get(program).resolve(route);
		try {
			return Optional.ofNullable(this.monitoringClient.get().uri(address).retrieve().body(JsonNode.class));
		}
		catch (RestClientException ex) {
			return Optional.empty();
		}
	}

}
