package br.com.pedimova.order.infrastructure.messaging;

import java.util.UUID;

import br.com.pedimova.order.domain.model.CancellationReason;
import br.com.pedimova.order.domain.service.PaymentAnswerService;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * Takes in what the payments tell, one at a time (ADR 0026), as StockAnswerListener does
 * with the stock.
 */
@Component
class PaymentAnswerListener {

	private final PaymentAnswerService paymentAnswerService;

	private final Receipts receipts;

	private final JsonMapper jsonMapper;

	PaymentAnswerListener(PaymentAnswerService paymentAnswerService, Receipts receipts, JsonMapper jsonMapper) {
		this.paymentAnswerService = paymentAnswerService;
		this.receipts = receipts;
		this.jsonMapper = jsonMapper;
	}

	@RabbitListener(queues = "orders.payments")
	void receive(Message message) {
		PaymentEvent event = this.jsonMapper.readValue(message.getBody(), PaymentEvent.class);
		UUID order = event.payment().orderId();
		switch (event.type()) {
			case "payment.approved" -> this.paymentAnswerService.approved(event.id(), order);
			case "payment.declined" -> this.paymentAnswerService.notPaid(event.id(), order, event.payment().toReason());
			case "payment.expired" ->
				this.paymentAnswerService.notPaid(event.id(), order, CancellationReason.PAYMENT_EXPIRED);
			case "refund.completed" -> this.paymentAnswerService.refunded(event.id(), order, event.toRefund());
			default -> throw new IllegalArgumentException("Unknown type of event");
		}
		this.receipts.processed(message);
	}

}
