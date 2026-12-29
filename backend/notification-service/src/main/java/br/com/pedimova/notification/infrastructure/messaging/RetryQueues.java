package br.com.pedimova.notification.infrastructure.messaging;

import java.time.Duration;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import br.com.pedimova.notification.domain.service.NotificationService.NextTry;

import org.springframework.amqp.AmqpException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.core.MessageDeliveryMode;
import org.springframework.amqp.rabbit.connection.CorrelationData;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.stereotype.Component;

/**
 * Where a message waits for its next try without holding the ones behind it (ADR 0029): a
 * queue that nobody reads, from which RabbitMQ sends it back to its own queue once its
 * time is over. A queue expires only what is at its head, so each pause has a queue of
 * its own: in it, the first to come in is always the first to leave.
 */
@Component
class RetryQueues {

	static final String EXCHANGE = "pedimova.retry";

	private static final Duration CONFIRMATION_LIMIT = Duration.ofSeconds(5);

	private final RabbitTemplate rabbitTemplate;

	RetryQueues(RabbitTemplate rabbitTemplate) {
		this.rabbitTemplate = rabbitTemplate;
	}

	/**
	 * Puts the message to wait. Only after this returns may RabbitMQ forget the message
	 * that came.
	 * @throws RetryNotKeptException when RabbitMQ does not say that it keeps it
	 */
	void waitForNextTry(Message message, NextTry nextTry) {
		String queue = OrderEventListener.QUEUE + ".retry-" + nextTry.queue();
		CorrelationData correlation = new CorrelationData(message.getMessageProperties().getMessageId());
		try {
			this.rabbitTemplate.send(EXCHANGE, queue, copyOf(message, nextTry.pause()), correlation);
			boolean kept = correlation.getFuture().get(CONFIRMATION_LIMIT.toMillis(), TimeUnit.MILLISECONDS).ack()
					&& correlation.getReturned() == null;
			if (!kept) {
				throw new RetryNotKeptException(null);
			}
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			throw new RetryNotKeptException(ex);
		}
		catch (AmqpException | ExecutionException | TimeoutException ex) {
			throw new RetryNotKeptException(ex);
		}
	}

	// A new message, without what RabbitMQ wrote on the last one about its way until
	// here. The trace goes on by itself, and so does the session of the lab.
	private static Message copyOf(Message message, Duration pause) {
		return MessageBuilder.withBody(message.getBody())
			.setContentType(message.getMessageProperties().getContentType())
			.setContentEncoding(message.getMessageProperties().getContentEncoding())
			.setDeliveryMode(MessageDeliveryMode.PERSISTENT)
			.setMessageId(message.getMessageProperties().getMessageId())
			.setType(message.getMessageProperties().getType())
			.setTimestamp(message.getMessageProperties().getTimestamp())
			.setExpiration(Long.toString(pause.toMillis()))
			.build();
	}

}
