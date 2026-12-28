package br.com.pedimova.notification.infrastructure.messaging;

import br.com.pedimova.notification.domain.service.NotificationService;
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

	private final JsonMapper jsonMapper;

	OrderEventListener(NotificationService notificationService, RetryQueues retryQueues, JsonMapper jsonMapper) {
		this.notificationService = notificationService;
		this.retryQueues = retryQueues;
		this.jsonMapper = jsonMapper;
	}

	@RabbitListener(queues = QUEUE)
	void receive(Message message) {
		OrderEvent event = this.jsonMapper.readValue(message.getBody(), OrderEvent.class);
		this.notificationService.tell(event.toNews())
			.ifPresent((nextTry) -> this.retryQueues.waitForNextTry(message, nextTry));
	}

}
