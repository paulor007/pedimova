package br.com.pedimova.ops.domain.model;

import java.util.List;

/**
 * An event with how it stands in each service it goes to.
 */
public record TrailEntry(RecordedEvent event, List<Delivery> deliveries) {

	public TrailEntry {
		deliveries = List.copyOf(deliveries);
	}

}
