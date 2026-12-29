package br.com.pedimova.ops.infrastructure.messaging;

import java.time.Instant;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;

import br.com.pedimova.ops.core.tracing.LabBaggage;
import br.com.pedimova.ops.domain.model.EventType;
import br.com.pedimova.ops.domain.model.RecordedEvent;
import br.com.pedimova.ops.domain.service.EventContent;
import br.com.pedimova.ops.domain.service.LabService;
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

	// What somebody in a session of the lab does with an order.
	private static final Set<EventType> DONE_BY_A_VISITOR = EnumSet.of(EventType.ORDER_CREATED,
			EventType.PAYMENT_APPROVED, EventType.PAYMENT_DECLINED, EventType.ORDER_CANCELLED);

	private final TrailService trailService;

	private final LabService labService;

	private final JsonMapper jsonMapper;

	AuditListener(TrailService trailService, LabService labService, JsonMapper jsonMapper) {
		this.trailService = trailService;
		this.labService = labService;
		this.jsonMapper = jsonMapper;
	}

	@RabbitListener(queues = "ops.events")
	void receive(Message message) {
		if (ReceiptMessage.TYPE.equals(message.getMessageProperties().getType())) {
			this.trailService.settle(this.jsonMapper.readValue(message.getBody(), ReceiptMessage.class).toReceipt());
		}
		else {
			RecordedEvent event = event(message);
			this.trailService.record(event);
			String labSession = LabBaggage.in(message.getMessageProperties().getHeader(LabBaggage.HEADER));
			if (labSession != null && DONE_BY_A_VISITOR.contains(event.type())) {
				this.labService.used(labSession);
			}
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
