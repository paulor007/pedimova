package br.com.pedimova.payment.infrastructure.messaging;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Date;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.Collectors;

import br.com.pedimova.payment.core.tracing.LabSession;
import io.opentelemetry.context.Scope;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.core.MessageBuilderSupport;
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
 *
 * <p>
 * The trail of the events gets a copy of each one, on its own exchange (ADR 0032). On the
 * same one, its queue would take every event, and one that no service receives would no
 * longer be noticed.
 */
@Component
class EventBroker {

	static final String EXCHANGE = "pedimova.events";

	static final String TRAIL = "pedimova.audit";

	private static final String TRACE_PARENT = "traceparent";

	private static final String BAGGAGE = "baggage";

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
		Set<UUID> received = send(EXCHANGE, events);
		List<OutboxEvent> told = events.stream().filter((event) -> received.contains(event.id())).toList();
		// If this fails, the services receive the event again, and know it by its id.
		return told.isEmpty() ? List.of() : List.copyOf(send(TRAIL, told));
	}

	private Set<UUID> send(String exchange, List<OutboxEvent> events) {
		// All on one channel, which keeps the order. By default a channel waits for
		// its confirmation and each event would go through another one.
		List<CorrelationData> sent = this.rabbitTemplate
			.invoke((channel) -> events.stream().map((event) -> send(channel, exchange, event)).toList());
		long deadline = System.nanoTime() + CONFIRMATION_LIMIT.toNanos();
		return sent.stream()
			.filter((correlation) -> isKept(correlation, deadline))
			.map((correlation) -> UUID.fromString(correlation.getId()))
			.collect(Collectors.toSet());
	}

	private CorrelationData send(RabbitOperations channel, String exchange, OutboxEvent event) {
		CorrelationData correlation = new CorrelationData(event.id().toString());
		try (Scope trace = this.outboxTrace.of(event.traceParent(), event.labSession())) {
			channel.send(exchange, event.type(), message(event), correlation);
		}
		return correlation;
	}

	// The template writes the trace and the session of the lab on what it sends to the
	// services; what goes to the trail is no step of it (TracingConfiguration), and takes
	// them from here.
	private Message message(OutboxEvent event) {
		MessageBuilderSupport<Message> message = MessageBuilder.withBody(this.jsonMapper.writeValueAsBytes(event))
			.setContentType(MessageProperties.CONTENT_TYPE_JSON)
			.setContentEncoding(StandardCharsets.UTF_8.name())
			.setDeliveryMode(MessageDeliveryMode.PERSISTENT)
			.setMessageId(event.id().toString())
			.setType(event.type())
			.setTimestamp(Date.from(event.occurredAt()));
		if (event.traceParent() != null) {
			message.setHeader(TRACE_PARENT, event.traceParent());
		}
		if (event.labSession() != null) {
			message.setHeader(BAGGAGE, LabSession.baggageOf(event.labSession()));
		}
		return message.build();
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
