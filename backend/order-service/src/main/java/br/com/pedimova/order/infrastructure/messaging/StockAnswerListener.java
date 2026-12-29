package br.com.pedimova.order.infrastructure.messaging;

import br.com.pedimova.order.domain.service.StockAnswerService;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * Takes in the answers of the stock, one at a time (ADR 0023). RabbitMQ forgets a message
 * only after this method returns, with everything already in the database; what happens
 * to one that fails is in FailedMessages.
 */
@Component
class StockAnswerListener {

	private final StockAnswerService stockAnswerService;

	private final Receipts receipts;

	private final JsonMapper jsonMapper;

	StockAnswerListener(StockAnswerService stockAnswerService, Receipts receipts, JsonMapper jsonMapper) {
		this.stockAnswerService = stockAnswerService;
		this.receipts = receipts;
		this.jsonMapper = jsonMapper;
	}

	@RabbitListener(queues = "orders.stock")
	void receive(Message message) {
		StockEvent event = this.jsonMapper.readValue(message.getBody(), StockEvent.class);
		switch (event.type()) {
			case "stock.reserved" -> this.stockAnswerService.reserved(event.id(), event.reservation().orderId());
			case "stock.rejected" -> this.stockAnswerService.rejected(event.id(), event.reservation().orderId());
			default -> throw new IllegalArgumentException("Unknown type of event");
		}
		this.receipts.processed(message);
	}

}
