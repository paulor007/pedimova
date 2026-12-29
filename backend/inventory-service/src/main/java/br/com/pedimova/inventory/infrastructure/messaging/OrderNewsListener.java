package br.com.pedimova.inventory.infrastructure.messaging;

import br.com.pedimova.inventory.domain.service.ReservationService;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * Takes in the news of the orders, one at a time (ADR 0023), as ProductNewsListener does
 * with those of the products.
 */
@Component
class OrderNewsListener {

	private final ReservationService reservationService;

	private final Receipts receipts;

	private final JsonMapper jsonMapper;

	OrderNewsListener(ReservationService reservationService, Receipts receipts, JsonMapper jsonMapper) {
		this.reservationService = reservationService;
		this.receipts = receipts;
		this.jsonMapper = jsonMapper;
	}

	@RabbitListener(queues = "inventory.orders")
	void receive(Message message) {
		OrderEvent event = this.jsonMapper.readValue(message.getBody(), OrderEvent.class);
		switch (event.type()) {
			case "order.created" -> this.reservationService.reserve(event.id(), event.order().toReserve());
			case "order.cancelled" ->
				this.reservationService.cancel(event.id(), event.order().id(), event.order().number());
			case "order.shipped" ->
				this.reservationService.deduct(event.id(), event.order().id(), event.order().number());
			default -> throw new IllegalArgumentException("Unknown type of event");
		}
		this.receipts.processed(message);
	}

}
