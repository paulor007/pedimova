package br.com.pedimova.ops.domain.service;

import java.time.Clock;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import br.com.pedimova.ops.domain.exception.AnotherLabSessionException;
import br.com.pedimova.ops.domain.model.DeadLetter;
import br.com.pedimova.ops.domain.model.DeadLetters;
import br.com.pedimova.ops.domain.model.DeadMessage;
import br.com.pedimova.ops.domain.model.Delivery;
import br.com.pedimova.ops.domain.model.DeliveryStatus;
import br.com.pedimova.ops.domain.model.EventQueue;
import br.com.pedimova.ops.domain.repository.Trail;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The messages that failed for good, and what a person decides about each one (RF28).
 */
@Service
public class DeadLetterService {

	/** How many messages of each queue are shown; the total counts all of them. */
	static final int LIMIT_OF_EACH_QUEUE = 50;

	private static final Logger logger = LoggerFactory.getLogger(DeadLetterService.class);

	private final DeadLetterQueues deadLetterQueues;

	private final Trail trail;

	private final LabService labService;

	private final TransactionTemplate transactionTemplate;

	private final Clock clock;

	DeadLetterService(DeadLetterQueues deadLetterQueues, Trail trail, LabService labService,
			TransactionTemplate transactionTemplate, Clock clock) {
		this.deadLetterQueues = deadLetterQueues;
		this.trail = trail;
		this.labService = labService;
		this.transactionTemplate = transactionTemplate;
		this.clock = clock;
	}

	/**
	 * How many messages wait for someone to look at them. Those of the lab, which failed
	 * on purpose, are left out; of a queue with more than are shown, only among those.
	 */
	public int count() {
		int total = this.deadLetterQueues.count();
		if (total == 0) {
			return 0;
		}
		long ofTheLab = this.deadLetterQueues.read(LIMIT_OF_EACH_QUEUE)
			.stream()
			.filter((message) -> message.labSession() != null)
			.count();
		return Math.toIntExact(Math.max(0, total - ofTheLab));
	}

	/**
	 * The messages, the last to fail first.
	 * @param labSession the session of the lab of who asks, or null
	 */
	public DeadLetters list(String labSession) {
		List<DeadMessage> messages = this.deadLetterQueues.read(LIMIT_OF_EACH_QUEUE);
		Set<UUID> events = messages.stream()
			.map(DeadMessage::eventId)
			.filter(Objects::nonNull)
			.collect(Collectors.toSet());
		Set<UUID> recorded = this.trail.recordedAmong(events);
		Map<Destination, Delivery> deliveries = this.trail.deliveriesOf(events)
			.stream()
			.collect(Collectors.toMap((delivery) -> new Destination(delivery.eventId(), delivery.queue()),
					Function.identity()));
		Set<String> open = this.labService.openAmong(
				messages.stream().map(DeadMessage::labSession).filter(Objects::nonNull).collect(Collectors.toSet()));
		List<DeadLetter> shown = messages.stream()
			.sorted(Comparator.comparing(DeadMessage::diedAt, Comparator.nullsFirst(Comparator.naturalOrder()))
				.reversed())
			.map((message) -> new DeadLetter(message, message.eventId() != null && recorded.contains(message.eventId()),
					deliveries.get(new Destination(message.eventId(), message.queue())),
					reserved(message.labSession(), open, labSession)))
			.toList();
		// Some may have come in or gone out between the two questions.
		return new DeadLetters(Math.max(shown.size(), this.deadLetterQueues.count()), shown);
	}

	/**
	 * Sends a message back to the service that could not deal with it. Until the end of
	 * the transaction the row is locked: what the service says of the new attempt is
	 * written after it, and never before.
	 * @param labSession the session of the lab of who decides, or null
	 */
	public void sendBack(EventQueue queue, String key, String who, String labSession) {
		this.deadLetterQueues.take(queue, key, (held) -> this.transactionTemplate.executeWithoutResult((status) -> {
			checkDecides(held.message(), labSession);
			decide(held.message(), DeliveryStatus.RETRYING, who);
			held.sendBack();
		}));
		logger.info("The message {} went back to {}", key, queue.queueName());
	}

	/**
	 * Takes a message out for good. Who did it is written down first: if the message then
	 * stays, it is still in the list and can be discarded again.
	 * @param labSession the session of the lab of who decides, or null
	 */
	public void discard(EventQueue queue, String key, String who, String labSession) {
		this.deadLetterQueues.take(queue, key, (held) -> this.transactionTemplate.executeWithoutResult((status) -> {
			checkDecides(held.message(), labSession);
			decide(held.message(), DeliveryStatus.DISCARDED, who);
		}));
		logger.info("The message {} of {} was discarded", key, queue.queueName());
	}

	private static boolean reserved(String owner, Set<String> open, String labSession) {
		return owner != null && !owner.equals(labSession) && open.contains(owner);
	}

	// What a visitor made fail is part of what they are looking at. Once the session is
	// over, it is a message like any other.
	private void checkDecides(DeadMessage message, String labSession) {
		String owner = message.labSession();
		if (owner != null && reserved(owner, this.labService.openAmong(List.of(owner)), labSession)) {
			throw new AnotherLabSessionException();
		}
	}

	// A message without an event has no line in the trail to write in, and neither has
	// one of the trail itself, which nobody waits an answer of.
	private void decide(DeadMessage message, DeliveryStatus status, String who) {
		if (message.eventId() != null && message.queue() != EventQueue.OPS_EVENTS) {
			this.trail.decide(message.eventId(), message.queue(), status, who, this.clock.instant());
		}
	}

	private record Destination(UUID eventId, EventQueue queue) {

	}

}
