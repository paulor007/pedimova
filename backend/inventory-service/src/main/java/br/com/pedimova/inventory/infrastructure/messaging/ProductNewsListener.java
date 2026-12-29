package br.com.pedimova.inventory.infrastructure.messaging;

import br.com.pedimova.inventory.domain.service.ProductNewsService;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * Takes in the news of the products, one at a time (ADR 0021). RabbitMQ forgets a message
 * only after this method returns, with everything already in the database; what happens
 * to one that fails is in FailedMessages.
 */
@Component
class ProductNewsListener {

	private final ProductNewsService productNewsService;

	private final Receipts receipts;

	private final JsonMapper jsonMapper;

	ProductNewsListener(ProductNewsService productNewsService, Receipts receipts, JsonMapper jsonMapper) {
		this.productNewsService = productNewsService;
		this.receipts = receipts;
		this.jsonMapper = jsonMapper;
	}

	@RabbitListener(queues = "inventory.products")
	void receive(Message message) {
		ProductEvent event = this.jsonMapper.readValue(message.getBody(), ProductEvent.class);
		switch (event.type()) {
			case "product.created", "product.updated" ->
				this.productNewsService.saved(event.id(), event.product().toCopy());
			case "product.deleted" -> this.productNewsService.deleted(event.id(), event.product().toCopy());
			default -> throw new IllegalArgumentException("Unknown type of event");
		}
		this.receipts.processed(message);
	}

}
