package br.com.pedimova.ops.api.model;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import br.com.pedimova.ops.domain.model.EventType;
import br.com.pedimova.ops.domain.model.PlatformService;
import br.com.pedimova.ops.domain.model.TrailEntry;

/**
 * An event of the trail, as the list shows it.
 *
 * @param source the service that told it
 * @param orderNumber null when it is about a product
 * @param traceId null when it had no trace
 */
public record EventModel(UUID id, EventType type, PlatformService source, Long orderNumber, Instant occurredAt,
		String traceId, List<DeliveryModel> deliveries) {

	public static EventModel of(TrailEntry entry) {
		return new EventModel(entry.event().id(), entry.event().type(), entry.event().type().source(),
				entry.event().orderNumber(), entry.event().occurredAt(), entry.event().traceId(),
				entry.deliveries().stream().map(DeliveryModel::of).toList());
	}

}
