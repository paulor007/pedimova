package br.com.pedimova.notification.infrastructure.messaging;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import br.com.pedimova.notification.domain.service.NotificationService.NextTry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.AmqpException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.core.MessageDeliveryMode;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.connection.CorrelationData;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.stereotype.Component;

/**
 * Tells the trail of the events how each one ended here (ADR 0032). It is told before
 * RabbitMQ forgets the message: if the word does not get there, the message comes again,
 * changes nothing (RN14), and the word is given again.
 */
@Component
class Receipts {

	static final String EXCHANGE = "pedimova.audit";

	/** The type of the message, where an event has its own name. */
	static final String TYPE = "receipt";

	private static final Logger logger = LoggerFactory.getLogger(Receipts.class);

	private static final Duration CONFIRMATION_LIMIT = Duration.ofSeconds(5);

	private final RabbitTemplate rabbitTemplate;

	private final JsonMapper jsonMapper;

	Receipts(RabbitTemplate rabbitTemplate, JsonMapper jsonMapper) {
		this.rabbitTemplate = rabbitTemplate;
		this.jsonMapper = jsonMapper;
	}

	/**
	 * This service did its part, or saw that there was nothing to do.
	 * @throws ReceiptNotKeptException when RabbitMQ does not say that it keeps the word
	 */
	void processed(Message message) {
		send(message, "PROCESSED", null, null, null);
	}

	/**
	 * The e-mail failed, and there is another attempt to come.
	 * @throws ReceiptNotKeptException when RabbitMQ does not say that it keeps the word
	 */
	void waitsForNextTry(Message message, NextTry nextTry) {
		send(message, "RETRYING", nextTry.afterAttempt(), Instant.now().plus(nextTry.pause()), "MailNotSentException");
	}

	/**
	 * It failed, and goes back to its queue.
	 * @param reason a code, and never the text of an error, which may have personal data
	 */
	void goesBack(Message message, String reason) {
		sendIfPossible(message, "RETRYING", null, null, reason);
	}

	/**
	 * It failed for good, and goes to the dead letter queue.
	 * @param reason a code, as above
	 */
	void isDead(Message message, Integer attempts, String reason) {
		sendIfPossible(message, "DEAD", attempts, null, reason);
	}

	// Where the message goes does not depend on this word, and the dead letter queue
	// itself says what is in it.
	private void sendIfPossible(Message message, String status, Integer attempts, Instant nextTryAt, String reason) {
		try {
			send(message, status, attempts, nextTryAt, reason);
		}
		catch (ReceiptNotKeptException ex) {
			logger.warn("The trail was not told of the message {}: {}", message.getMessageProperties().getMessageId(),
					status);
		}
	}

	private void send(Message message, String status, Integer attempts, Instant nextTryAt, String reason) {
		UUID eventId = eventIdOf(message);
		if (eventId == null) {
			// Nobody could tell which event this is about.
			return;
		}
		Receipt receipt = new Receipt(eventId, message.getMessageProperties().getConsumerQueue(), status, attempts,
				nextTryAt, reason, Instant.now());
		CorrelationData correlation = new CorrelationData();
		try {
			this.rabbitTemplate.send(EXCHANGE, "", messageWith(receipt), correlation);
			boolean kept = correlation.getFuture().get(CONFIRMATION_LIMIT.toMillis(), TimeUnit.MILLISECONDS).ack()
					&& correlation.getReturned() == null;
			if (!kept) {
				throw new ReceiptNotKeptException(null);
			}
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			throw new ReceiptNotKeptException(ex);
		}
		catch (AmqpException | ExecutionException | TimeoutException ex) {
			throw new ReceiptNotKeptException(ex);
		}
	}

	private Message messageWith(Receipt receipt) {
		return MessageBuilder.withBody(this.jsonMapper.writeValueAsBytes(receipt))
			.setContentType(MessageProperties.CONTENT_TYPE_JSON)
			.setContentEncoding(StandardCharsets.UTF_8.name())
			.setDeliveryMode(MessageDeliveryMode.PERSISTENT)
			.setType(TYPE)
			.build();
	}

	private static UUID eventIdOf(Message message) {
		try {
			return UUID.fromString(String.valueOf(message.getMessageProperties().getMessageId()));
		}
		catch (IllegalArgumentException ex) {
			return null;
		}
	}

	private record Receipt(UUID eventId, String queue, String status, Integer attempts, Instant nextTryAt,
			String reason, Instant at) {

	}

}
