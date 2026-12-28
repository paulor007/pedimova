package br.com.pedimova.masterdata.infrastructure.messaging;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import io.opentelemetry.context.Scope;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.core.MessageDeliveryMode;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.connection.CorrelationData;
import org.springframework.amqp.rabbit.core.RabbitOperations;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.stereotype.Component;

/**
 * Sends events to RabbitMQ and says which ones it keeps. An event counts as kept only
 * when RabbitMQ confirms it and some queue took it: one that no queue takes would be lost
 * without a word.
 */
@Component
class EventBroker {

	static final String EXCHANGE = "pedimova.events";

	private static final Duration CONFIRMATION_LIMIT = Duration.ofSeconds(5);

	private final RabbitTemplate rabbitTemplate;

	private final JsonMapper jsonMapper;

	private final OutboxTrace outboxTrace;

	EventBroker(RabbitTemplate rabbitTemplate, JsonMapper jsonMapper, OutboxTrace outboxTrace) {
		this.rabbitTemplate = rabbitTemplate;
		this.jsonMapper = jsonMapper;
		this.outboxTrace = outboxTrace;
	}

	/**
	 * Sends the events, in this order.
	 * @return the ids of those that RabbitMQ keeps
	 * @throws org.springframework.amqp.AmqpException when RabbitMQ does not answer
	 */
	List<UUID> send(List<OutboxEvent> events) {
		// All on one channel, which keeps the order. By default a channel waits for
		// its confirmation and each event would go through another one.
		List<CorrelationData> sent = this.rabbitTemplate
			.invoke((channel) -> events.stream().map((event) -> send(channel, event)).toList());
		long deadline = System.nanoTime() + CONFIRMATION_LIMIT.toNanos();
		return sent.stream()
			.filter((correlation) -> isKept(correlation, deadline))
			.map((correlation) -> UUID.fromString(correlation.getId()))
			.toList();
	}

	private CorrelationData send(RabbitOperations channel, OutboxEvent event) {
		CorrelationData correlation = new CorrelationData(event.id().toString());
		try (Scope trace = this.outboxTrace.of(event.traceParent())) {
			channel.send(EXCHANGE, event.type(), message(event), correlation);
		}
		return correlation;
	}

	private Message message(OutboxEvent event) {
		return MessageBuilder.withBody(this.jsonMapper.writeValueAsBytes(event))
			.setContentType(MessageProperties.CONTENT_TYPE_JSON)
			.setContentEncoding(StandardCharsets.UTF_8.name())
			.setDeliveryMode(MessageDeliveryMode.PERSISTENT)
			.setMessageId(event.id().toString())
			.setType(event.type())
			.setTimestamp(Date.from(event.occurredAt()))
			.build();
	}

	// RabbitMQ gives a message back before it confirms it, so by the time of the
	// confirmation it is known whether any queue took it.
	private static boolean isKept(CorrelationData correlation, long deadline) {
		try {
			long left = Math.max(0, deadline - System.nanoTime());
			return correlation.getFuture().get(left, TimeUnit.NANOSECONDS).ack() && correlation.getReturned() == null;
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			return false;
		}
		catch (ExecutionException | TimeoutException ex) {
			return false;
		}
	}

}
