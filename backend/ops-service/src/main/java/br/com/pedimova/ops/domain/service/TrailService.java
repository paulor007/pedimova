package br.com.pedimova.ops.domain.service;

import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import br.com.pedimova.ops.core.data.Paging;
import br.com.pedimova.ops.domain.exception.EventNotFoundException;
import br.com.pedimova.ops.domain.model.Delivery;
import br.com.pedimova.ops.domain.model.EventQueue;
import br.com.pedimova.ops.domain.model.Receipt;
import br.com.pedimova.ops.domain.model.RecordedEvent;
import br.com.pedimova.ops.domain.model.TrailEntry;
import br.com.pedimova.ops.domain.model.TrailFilter;
import br.com.pedimova.ops.domain.model.TrailPage;
import br.com.pedimova.ops.domain.repository.Trail;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The trail of the events (RF27): what happened, and how each service that had something
 * to do about it stands.
 */
@Service
public class TrailService {

	private final Trail trail;

	private final Clock clock;

	TrailService(Trail trail, Clock clock) {
		this.trail = trail;
		this.clock = clock;
	}

	/** Writes an event down. The same one again changes nothing (RN14). */
	@Transactional
	public void record(RecordedEvent event) {
		this.trail.add(event);
		Instant now = this.clock.instant();
		EventQueue.of(event.type()).forEach((queue) -> this.trail.expect(event.id(), queue, now));
	}

	/**
	 * Writes down what a service said of an event. It may come before the event: the
	 * service is as fast as the trail.
	 */
	@Transactional
	public void settle(Receipt receipt) {
		this.trail.settle(receipt);
	}

	@Transactional(readOnly = true)
	public TrailPage list(TrailFilter filter, int requestedPage) {
		long total = this.trail.count(filter);
		int page = Paging.page(requestedPage, total);
		List<RecordedEvent> events = this.trail.find(filter, Paging.ROWS_PER_PAGE, (page - 1L) * Paging.ROWS_PER_PAGE);
		Map<UUID, List<Delivery>> deliveries = this.trail.deliveriesOf(events.stream().map(RecordedEvent::id).toList())
			.stream()
			.collect(Collectors.groupingBy(Delivery::eventId));
		return new TrailPage(
				events.stream().map((event) -> entry(event, deliveries.getOrDefault(event.id(), List.of()))).toList(),
				page, total);
	}

	@Transactional(readOnly = true)
	public TrailEntry findOrFail(UUID id) {
		RecordedEvent event = this.trail.findById(id).orElseThrow(() -> new EventNotFoundException(id));
		return entry(event, this.trail.deliveriesOf(List.of(id)));
	}

	// Always in the same order, whichever answered first.
	private static TrailEntry entry(RecordedEvent event, List<Delivery> deliveries) {
		return new TrailEntry(event, deliveries.stream().sorted(Comparator.comparing(Delivery::queue)).toList());
	}

}
