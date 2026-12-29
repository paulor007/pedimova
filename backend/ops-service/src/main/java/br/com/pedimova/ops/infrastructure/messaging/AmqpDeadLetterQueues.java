package br.com.pedimova.ops.infrastructure.messaging;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Date;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Consumer;
import java.util.regex.Pattern;

import br.com.pedimova.ops.core.tracing.LabBaggage;
import br.com.pedimova.ops.domain.exception.BrokerUnavailableException;
import br.com.pedimova.ops.domain.exception.DeadMessageNotFoundException;
import br.com.pedimova.ops.domain.model.DeadMessage;
import br.com.pedimova.ops.domain.model.EventQueue;
import br.com.pedimova.ops.domain.model.EventType;
import br.com.pedimova.ops.domain.service.DeadLetterQueues;
import br.com.pedimova.ops.domain.service.EventContent;
import com.rabbitmq.client.Channel;
import com.rabbitmq.client.GetResponse;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.AmqpException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.core.MessageBuilderSupport;
import org.springframework.amqp.core.MessageDeliveryMode;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.connection.CorrelationData;
import org.springframework.amqp.rabbit.core.ChannelCallback;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.amqp.rabbit.support.DefaultMessagePropertiesConverter;
import org.springframework.stereotype.Component;

/**
 * The dead letter queues over AMQP (ADR 0033). To look at a message is to receive it
 * without saying that it was dealt with, and then to give it back: RabbitMQ puts it where
 * it was. If this service stops halfway, or the connection falls, RabbitMQ gives back by
 * itself whatever was being held.
 */
@Component
class AmqpDeadLetterQueues implements DeadLetterQueues {

	/** Where a message goes back to the queue named in its routing key. */
	static final String EXCHANGE = "pedimova.redelivery";

	private static final Duration CONFIRMATION_LIMIT = Duration.ofSeconds(5);

	// What may be a part of an address; the id of an event always may.
	private static final Pattern KEY = Pattern.compile("[A-Za-z0-9-]{1,100}");

	private final RabbitTemplate rabbitTemplate;

	private final JsonMapper jsonMapper;

	private final DefaultMessagePropertiesConverter converter = new DefaultMessagePropertiesConverter();

	// A message held by one request is out of the sight of the others, which would
	// say that it is not there: they wait for their turn.
	private final ReentrantLock turn = new ReentrantLock();

	AmqpDeadLetterQueues(RabbitTemplate rabbitTemplate, JsonMapper jsonMapper) {
		this.rabbitTemplate = rabbitTemplate;
		this.jsonMapper = jsonMapper;
	}

	@Override
	public int count() {
		return onChannel((channel) -> {
			int total = 0;
			for (EventQueue queue : EventQueue.values()) {
				total += (int) channel.messageCount(queue.deadLetterQueueName());
			}
			return total;
		});
	}

	@Override
	public List<DeadMessage> read(int limitOfEachQueue) {
		return onChannel((channel) -> {
			List<DeadMessage> messages = new ArrayList<>();
			for (EventQueue queue : EventQueue.values()) {
				read(channel, queue, limitOfEachQueue, messages);
			}
			return messages;
		});
	}

	private void read(Channel channel, EventQueue queue, int limit, List<DeadMessage> messages) throws IOException {
		long last = 0;
		try {
			for (int count = 0; count < limit; count++) {
				GetResponse response = channel.basicGet(queue.deadLetterQueueName(), false);
				if (response == null) {
					return;
				}
				last = response.getEnvelope().getDeliveryTag();
				messages.add(describe(queue, messageOf(response)));
			}
		}
		finally {
			giveBackUpTo(last, channel);
		}
	}

	@Override
	public void take(EventQueue queue, String key, Consumer<HeldMessage> decision) {
		RuntimeException refusal = onChannel((channel) -> {
			// The last of the messages before this one, which go back as they are.
			long others = 0;
			try {
				GetResponse response = channel.basicGet(queue.deadLetterQueueName(), false);
				while (response != null) {
					long tag = response.getEnvelope().getDeliveryTag();
					Message message = messageOf(response);
					if (keyOf(message).equals(key)) {
						return decide(channel, tag, new Held(describe(queue, message), message), decision);
					}
					others = tag;
					response = channel.basicGet(queue.deadLetterQueueName(), false);
				}
				return new DeadMessageNotFoundException();
			}
			finally {
				giveBackUpTo(others, channel);
			}
		});
		if (refusal != null) {
			throw refusal;
		}
	}

	// What the decision throws is given to the caller as it is: the template would
	// take it for an error of RabbitMQ.
	private static RuntimeException decide(Channel channel, long tag, HeldMessage held, Consumer<HeldMessage> decision)
			throws IOException {
		try {
			decision.accept(held);
		}
		catch (RuntimeException ex) {
			channel.basicNack(tag, false, true);
			return ex;
		}
		channel.basicAck(tag, false);
		return null;
	}

	private static void giveBackUpTo(long deliveryTag, Channel channel) throws IOException {
		if (deliveryTag > 0) {
			channel.basicNack(deliveryTag, true, true);
		}
	}

	private <T> T onChannel(ChannelCallback<T> action) {
		this.turn.lock();
		try {
			return this.rabbitTemplate.execute(action);
		}
		catch (AmqpException ex) {
			throw new BrokerUnavailableException(ex);
		}
		finally {
			this.turn.unlock();
		}
	}

	private Message messageOf(GetResponse response) {
		MessageProperties properties = this.converter.toMessageProperties(response.getProps(), response.getEnvelope(),
				StandardCharsets.UTF_8.name());
		return new Message(response.getBody(), properties);
	}

	private DeadMessage describe(EventQueue queue, Message message) {
		MessageProperties properties = message.getMessageProperties();
		return new DeadMessage(queue, keyOf(message), eventIdOf(properties.getMessageId()),
				EventType.named(properties.getType()).orElse(null), orderNumberOf(message),
				diedAt(properties, queue.queueName()), TraceIds.of(message),
				LabBaggage.in(properties.getHeader(LabBaggage.HEADER)));
	}

	private static String keyOf(Message message) {
		String id = message.getMessageProperties().getMessageId();
		if (id != null && KEY.matcher(id).matches()) {
			return id;
		}
		try {
			byte[] digest = MessageDigest.getInstance("SHA-256").digest(message.getBody());
			return "body-" + HexFormat.of().formatHex(digest);
		}
		catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException("Every Java has SHA-256", ex);
		}
	}

	private static UUID eventIdOf(String messageId) {
		try {
			return (messageId != null) ? UUID.fromString(messageId) : null;
		}
		catch (IllegalArgumentException ex) {
			return null;
		}
	}

	// A message may be here because nobody can read it.
	private Long orderNumberOf(Message message) {
		try {
			return EventContent.orderNumberOf(this.jsonMapper.readTree(message.getBody()));
		}
		catch (JacksonException ex) {
			return null;
		}
	}

	// RabbitMQ writes on a message each queue it died in, with the moment.
	private static Instant diedAt(MessageProperties properties, String queueName) {
		List<Map<String, ?>> deaths = properties.getXDeathHeader();
		if (deaths == null) {
			return null;
		}
		return deaths.stream()
			.filter((death) -> queueName.equals(String.valueOf(death.get("queue"))))
			.map((death) -> death.get("time"))
			.filter(Date.class::isInstance)
			.map((time) -> ((Date) time).toInstant())
			.findFirst()
			.orElse(null);
	}

	/**
	 * A message that is held until the decision about it ends.
	 */
	private final class Held implements HeldMessage {

		private final DeadMessage description;

		private final Message message;

		Held(DeadMessage description, Message message) {
			this.description = description;
			this.message = message;
		}

		@Override
		public DeadMessage message() {
			return this.description;
		}

		// It leaves the dead letter queue only once RabbitMQ says that the other queue
		// has it. If something fails between the two, it is in both, and its service
		// knows it by its id (RN14).
		@Override
		public void sendBack() {
			CorrelationData correlation = new CorrelationData(this.description.key());
			try {
				AmqpDeadLetterQueues.this.rabbitTemplate.send(EXCHANGE, this.description.queue().queueName(), copy(),
						correlation);
				boolean kept = correlation.getFuture().get(CONFIRMATION_LIMIT.toMillis(), TimeUnit.MILLISECONDS).ack()
						&& correlation.getReturned() == null;
				if (!kept) {
					throw new BrokerUnavailableException(null);
				}
			}
			catch (InterruptedException ex) {
				Thread.currentThread().interrupt();
				throw new BrokerUnavailableException(ex);
			}
			catch (AmqpException | ExecutionException | TimeoutException ex) {
				throw new BrokerUnavailableException(ex);
			}
		}

		// A new message, without what RabbitMQ wrote on this one about how it failed, and
		// still in the trace of the change it tells and in its session of the lab.
		private Message copy() {
			MessageProperties properties = this.message.getMessageProperties();
			MessageBuilderSupport<Message> copy = MessageBuilder.withBody(this.message.getBody())
				.setContentType(properties.getContentType())
				.setContentEncoding(properties.getContentEncoding())
				.setDeliveryMode(MessageDeliveryMode.PERSISTENT)
				.setMessageId(properties.getMessageId())
				.setType(properties.getType())
				.setTimestamp(properties.getTimestamp());
			for (String header : List.of(TraceIds.TRACE_PARENT, LabBaggage.HEADER)) {
				Object value = properties.getHeader(header);
				if (value != null) {
					copy.setHeader(header, value);
				}
			}
			return copy.build();
		}

	}

}
