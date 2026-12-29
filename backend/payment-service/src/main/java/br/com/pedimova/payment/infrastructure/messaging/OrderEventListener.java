package br.com.pedimova.payment.infrastructure.messaging;

import br.com.pedimova.payment.core.tracing.LabSession;
import br.com.pedimova.payment.domain.service.OrderNewsService;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * Takes in the news of the orders, one at a time (ADR 0026). RabbitMQ forgets a message
 * only after this method returns, with everything already in the database; what happens
 * to one that fails is in FailedMessages.
 */
@Component
class OrderEventListener {

	private final OrderNewsService orderNewsService;

	private final Receipts receipts;

	private final JsonMapper jsonMapper;

	OrderEventListener(OrderNewsService orderNewsService, Receipts receipts, JsonMapper jsonMapper) {
		this.orderNewsService = orderNewsService;
		this.receipts = receipts;
		this.jsonMapper = jsonMapper;
	}

	@RabbitListener(queues = "payments.orders")
	void receive(Message message) {
		OrderEvent event = this.jsonMapper.readValue(message.getBody(), OrderEvent.class);
		switch (event.type()) {
			// The session of the lab comes at the side of the trace (ADR 0035).
			case "payment.requested" ->
				this.orderNewsService.paymentRequested(event.id(), event.order().toRequest(LabSession.current()));
			case "order.cancelled" ->
				this.orderNewsService.orderCancelled(event.id(), event.order().id(), event.order().wasPaid());
			default -> throw new IllegalArgumentException("Unknown type of event");
		}
		this.receipts.processed(message);
	}

}
