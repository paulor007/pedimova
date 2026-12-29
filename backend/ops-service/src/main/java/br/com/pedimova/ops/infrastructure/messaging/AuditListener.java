package br.com.pedimova.ops.infrastructure.messaging;

import java.time.Instant;
import java.util.UUID;

import br.com.pedimova.ops.domain.model.EventType;
import br.com.pedimova.ops.domain.model.RecordedEvent;
import br.com.pedimova.ops.domain.service.EventContent;
import br.com.pedimova.ops.domain.service.TrailService;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * Takes in a copy of every event, and what each service says of those it received (ADR
 * 0032), one at a time. RabbitMQ forgets a message only after this method returns, with
 * everything already in the database; what happens to one that fails is in
 * FailedMessages.
 */
@Component
class AuditListener {

	private final TrailService trailService;

	private final JsonMapper jsonMapper;

	AuditListener(TrailService trailService, JsonMapper jsonMapper) {
		this.trailService = trailService;
		this.jsonMapper = jsonMapper;
	}

	@RabbitListener(queues = "ops.events")
	void receive(Message message) {
		if (ReceiptMessage.TYPE.equals(message.getMessageProperties().getType())) {
			this.trailService.settle(this.jsonMapper.readValue(message.getBody(), ReceiptMessage.class).toReceipt());
		}
		else {
			this.trailService.record(event(message));
		}
	}

	private RecordedEvent event(Message message) {
		JsonNode body = this.jsonMapper.readTree(message.getBody());
		EventType type = EventType.named(body.path("type").asString(""))
			.orElseThrow(() -> new IllegalArgumentException("Unknown type of event"));
		return new RecordedEvent(UUID.fromString(body.required("id").asString()), type,
				EventContent.orderNumberOf(body), Instant.parse(body.required("occurredAt").asString()),
				TraceIds.of(message), this.jsonMapper.writeValueAsString(EventContent.withoutPersonalData(body)));
	}

}
