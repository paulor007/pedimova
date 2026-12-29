package br.com.pedimova.ops.domain.model;

import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The queues this service knows are the ones RabbitMQ has: whoever changes the file
 * finds out here that the trail has to know it too.
 */
class EventQueueTests {

	private static final JsonNode DEFINITIONS = new JsonMapper()
		.readTree(Path.of("../../rabbitmq/definitions.json").toFile());

	@ParameterizedTest
	@EnumSource(EventQueue.class)
	void receivesTheEventsThatRabbitSendsIt(EventQueue queue) {
		Set<EventType> sent = keysOf("pedimova.events", queue.queueName()).stream()
			.flatMap((key) -> Arrays.stream(EventType.values())
				.filter((type) -> key.endsWith(".*") ? type.messageType().startsWith(key.substring(0, key.length() - 1))
						: type.messageType().equals(key)))
			.collect(Collectors.toSet());

		assertThat(queue.events()).isEqualTo(sent);
	}

	@ParameterizedTest
	@EnumSource(EventQueue.class)
	void hasADeadLetterQueueAndAWayBack(EventQueue queue) {
		assertThat(keysOf("pedimova.dead", queue.deadLetterQueueName())).containsExactly(queue.queueName());
		assertThat(keysOf("pedimova.redelivery", queue.queueName())).containsExactly(queue.queueName());
	}

	@Test
	void knowsEveryQueueOfAService() {
		List<String> queues = stream("queues").map((queue) -> queue.get("name").asString())
			.filter((name) -> !name.endsWith(".dlq") && !name.matches(".*\\.retry-\\d"))
			.toList();

		assertThat(queues).containsExactlyInAnyOrder(
				Arrays.stream(EventQueue.values()).map(EventQueue::queueName).toArray(String[]::new));
	}

	// On the exchange of the events its queue would take every one of them, and an event
	// that no service receives would no longer be noticed by the one that sends it.
	@Test
	void hearsOfTheEventsOnAnExchangeOfItsOwn() {
		assertThat(keysOf("pedimova.events", "ops.events")).isEmpty();
		assertThat(keysOf("pedimova.audit", "ops.events")).hasSize(1);
	}

	@Test
	void sendsNoEventTwiceToTheSameService() {
		for (EventType type : EventType.values()) {
			assertThat(EventQueue.of(type)).as(type.name())
				.isNotEmpty()
				.extracting(EventQueue::service)
				.doesNotHaveDuplicates();
		}
	}

	private static List<String> keysOf(String exchange, String queue) {
		return stream("bindings").filter((binding) -> exchange.equals(binding.get("source").asString()))
			.filter((binding) -> queue.equals(binding.get("destination").asString()))
			.map((binding) -> binding.get("routing_key").asString())
			.toList();
	}

	private static Stream<JsonNode> stream(String field) {
		return StreamSupport.stream(DEFINITIONS.get(field).spliterator(), false);
	}

}
