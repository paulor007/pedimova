package br.com.pedimova.notification.infrastructure.messaging;

import java.util.Optional;

import br.com.pedimova.notification.domain.service.NotificationService;
import br.com.pedimova.notification.domain.service.NotificationService.NextTry;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * Takes in the news of the orders that their customers are told of, one at a time (ADR
 * 0028). RabbitMQ forgets a message only after this method returns: with the e-mail sent,
 * or with a copy of the message waiting for the next try. What happens to one that fails
 * for good is in FailedMessages.
 */
@Component
class OrderEventListener {

	static final String QUEUE = "notifications.orders";

	private final NotificationService notificationService;

	private final RetryQueues retryQueues;

	private final Receipts receipts;

	private final JsonMapper jsonMapper;

	OrderEventListener(NotificationService notificationService, RetryQueues retryQueues, Receipts receipts,
			JsonMapper jsonMapper) {
		this.notificationService = notificationService;
		this.retryQueues = retryQueues;
		this.receipts = receipts;
		this.jsonMapper = jsonMapper;
	}

	@RabbitListener(queues = QUEUE)
	void receive(Message message) {
		OrderEvent event = this.jsonMapper.readValue(message.getBody(), OrderEvent.class);
		Optional<NextTry> nextTry = this.notificationService.tell(event.toNews());
		if (nextTry.isEmpty()) {
			this.receipts.processed(message);
			return;
		}
		// The word first: once the copy waits, nothing may bring this message again.
		this.receipts.waitsForNextTry(message, nextTry.get());
		this.retryQueues.waitForNextTry(message, nextTry.get());
	}

}
