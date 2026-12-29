package br.com.pedimova.ops.api.model;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.ops.domain.model.EventType;
import br.com.pedimova.ops.domain.model.PlatformService;
import br.com.pedimova.ops.domain.model.TrailEntry;

/**
 * An event with what it says.
 *
 * @param content the message, with a mark in place of what could tell who the customer is
 */
public record EventDetailModel(UUID id, EventType type, PlatformService source, Long orderNumber, Instant occurredAt,
		String traceId, List<DeliveryModel> deliveries, Map<String, Object> content) {

	public static EventDetailModel of(TrailEntry entry, Map<String, Object> content) {
		EventModel event = EventModel.of(entry);
		return new EventDetailModel(event.id(), event.type(), event.source(), event.orderNumber(), event.occurredAt(),
				event.traceId(), event.deliveries(), content);
	}

}
