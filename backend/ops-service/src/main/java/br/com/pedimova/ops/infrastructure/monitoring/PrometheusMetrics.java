package br.com.pedimova.ops.infrastructure.monitoring;

import java.time.Duration;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import br.com.pedimova.ops.domain.model.CallNumbers;
import br.com.pedimova.ops.domain.model.EventQueue;
import br.com.pedimova.ops.domain.model.PlatformProgram;
import br.com.pedimova.ops.domain.model.QueueLoad;
import br.com.pedimova.ops.domain.service.PlatformMetrics;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.JsonNode;

import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * The metrics, as Prometheus keeps them (ADR 0031): the calls are those Grafana shows,
 * and the queues, what RabbitMQ says of them every fifteen seconds.
 */
@Component
class PrometheusMetrics implements PlatformMetrics {

	static final String CALLS = "sum by (job) (increase(http_server_requests_seconds_count[5m]))";

	static final String ERRORS = "sum by (job) (increase(http_server_requests_seconds_count{status=~\"5..\"}[5m]))";

	static final String SLOWEST = "histogram_quantile(0.95, "
			+ "sum by (job, le) (rate(http_server_requests_seconds_bucket[5m]))) >= 0";

	static final String QUEUES = "{__name__=~\"rabbitmq_detailed_queue_(messages_ready|messages_unacked|consumers)\"}";

	private static final Logger logger = LoggerFactory.getLogger(PrometheusMetrics.class);

	private static final String READY = "rabbitmq_detailed_queue_messages_ready";

	private static final String PROCESSING = "rabbitmq_detailed_queue_messages_unacked";

	private static final String READERS = "rabbitmq_detailed_queue_consumers";

	private final RestClient monitoringClient;

	private final MonitoringProperties properties;

	PrometheusMetrics(RestClient monitoringClient, MonitoringProperties properties) {
		this.monitoringClient = monitoringClient;
		this.properties = properties;
	}

	@Override
	public Optional<Map<PlatformProgram, CallNumbers>> calls() {
		try {
			Map<PlatformProgram, Double> calls = byProgram(CALLS);
			Map<PlatformProgram, Double> errors = byProgram(ERRORS);
			Map<PlatformProgram, Double> slowest = byProgram(SLOWEST);
			Map<PlatformProgram, CallNumbers> numbers = new EnumMap<>(PlatformProgram.class);
			calls.forEach((program, count) -> numbers.put(program, new CallNumbers(Math.round(count),
					Math.round(errors.getOrDefault(program, 0.0)), durationOf(slowest.get(program)))));
			return Optional.of(numbers);
		}
		catch (RestClientException | NoNumbersException ex) {
			return notRead(ex);
		}
	}

	@Override
	public Optional<List<QueueLoad>> queues() {
		try {
			Map<Measure, Long> found = new HashMap<>();
			ask(QUEUES)
				.forEach((sample) -> found.merge(new Measure(labelOf(sample, "queue"), labelOf(sample, "__name__")),
						Math.round(valueOf(sample)), Long::sum));
			// Without RabbitMQ there is no sample at all, and that is not an empty queue.
			if (!found.keySet()
				.containsAll(Arrays.stream(EventQueue.values()).map(PrometheusMetrics::ready).toList())) {
				return Optional.empty();
			}
			return Optional.of(Arrays.stream(EventQueue.values()).map((queue) -> loadOf(queue, found)).toList());
		}
		catch (RestClientException | NoNumbersException ex) {
			return notRead(ex);
		}
	}

	private static Measure ready(EventQueue queue) {
		return new Measure(queue.queueName(), READY);
	}

	private static QueueLoad loadOf(EventQueue queue, Map<Measure, Long> found) {
		String name = queue.queueName();
		long retrying = found.entrySet()
			.stream()
			.filter((entry) -> entry.getKey().queue().startsWith(name + ".retry-")
					&& READY.equals(entry.getKey().measure()))
			.mapToLong(Map.Entry::getValue)
			.sum();
		// Someone may be looking at a dead message, which is then in the other number.
		long dead = found.getOrDefault(new Measure(queue.deadLetterQueueName(), READY), 0L)
				+ found.getOrDefault(new Measure(queue.deadLetterQueueName(), PROCESSING), 0L);
		return new QueueLoad(queue, found.getOrDefault(ready(queue), 0L),
				found.getOrDefault(new Measure(name, PROCESSING), 0L), retrying, dead,
				found.getOrDefault(new Measure(name, READERS), 0L));
	}

	private Map<PlatformProgram, Double> byProgram(String query) {
		Map<PlatformProgram, Double> values = new EnumMap<>(PlatformProgram.class);
		ask(query).forEach((sample) -> PlatformProgram.named(labelOf(sample, "job"))
			.ifPresent((program) -> values.put(program, valueOf(sample))));
		return values;
	}

	private List<JsonNode> ask(String query) {
		JsonNode answer = this.monitoringClient.get()
			.uri(this.properties.prometheus().resolve("/api/v1/query") + "?query={query}", query)
			.retrieve()
			.body(JsonNode.class);
		if (answer == null || !"success".equals(answer.path("status").asString(""))) {
			throw new NoNumbersException();
		}
		return answer.path("data").path("result").valueStream().toList();
	}

	private static String labelOf(JsonNode sample, String label) {
		return sample.path("metric").path(label).asString("");
	}

	// Prometheus writes a number as a text, at the side of its moment.
	private static double valueOf(JsonNode sample) {
		try {
			double value = Double.parseDouble(sample.path("value").path(1).asString(""));
			return Double.isFinite(value) ? value : 0;
		}
		catch (NumberFormatException ex) {
			throw new NoNumbersException();
		}
	}

	private static Duration durationOf(Double seconds) {
		return (seconds != null) ? Duration.ofNanos(Math.round(seconds * 1_000_000_000)) : null;
	}

	private static <T> Optional<T> notRead(RuntimeException ex) {
		logger.debug("Prometheus did not answer: {}", ex.getClass().getSimpleName());
		return Optional.empty();
	}

	private record Measure(String queue, String measure) {

	}

	/** Prometheus answered something else. */
	private static final class NoNumbersException extends RuntimeException {

	}

}
