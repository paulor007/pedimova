package br.com.pedimova.inventory.domain.service;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import br.com.pedimova.inventory.domain.model.OrderToReserve;
import br.com.pedimova.inventory.domain.model.OrderToReserve.Line;
import br.com.pedimova.inventory.domain.model.StockItem;
import br.com.pedimova.inventory.domain.model.StockMovement;
import br.com.pedimova.inventory.domain.repository.ProcessedEvents;
import br.com.pedimova.inventory.domain.repository.Reservations;
import br.com.pedimova.inventory.domain.repository.StockItemRepository;
import br.com.pedimova.inventory.domain.repository.StockMovementRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Holds the units of the new orders and gives back those of the cancelled ones (ADR
 * 0023). The news may come more than once and out of order, and each order still has one
 * answer and gives its units back once (RN14, RN24, RN25). The answer goes out by itself:
 * the table of the reservations writes it to the outbox.
 */
@Service
@Transactional
public class ReservationService {

	static final String CONSUMER = "inventory.orders";

	private final ProcessedEvents processedEvents;

	private final Reservations reservations;

	private final StockItemRepository stockItemRepository;

	private final StockMovementRepository stockMovementRepository;

	ReservationService(ProcessedEvents processedEvents, Reservations reservations,
			StockItemRepository stockItemRepository, StockMovementRepository stockMovementRepository) {
		this.processedEvents = processedEvents;
		this.reservations = reservations;
		this.stockItemRepository = stockItemRepository;
		this.stockMovementRepository = stockMovementRepository;
	}

	/**
	 * Holds every unit of the order, or none when some product is short (RN07). A product
	 * the stock does not know, or no longer has, has no units.
	 */
	public void reserve(UUID eventId, OrderToReserve order) {
		if (!this.processedEvents.add(CONSUMER, eventId)) {
			return;
		}
		Map<UUID, StockItem> items = itemsToChange(order.lines());
		boolean enough = order.lines().stream().allMatch((line) -> {
			StockItem item = items.get(line.productId());
			return item != null && item.getAvailable() >= line.quantity();
		});
		if (!enough) {
			this.reservations.reject(order);
			return;
		}
		if (this.reservations.hold(order)) {
			for (Line line : order.lines()) {
				StockItem item = items.get(line.productId());
				item.reserve(line.quantity());
				this.stockMovementRepository
					.save(StockMovement.reservation(item, line.quantity(), order.id(), order.number()));
			}
		}
	}

	/**
	 * Gives back what the order holds. When the stock has not heard of the order yet, the
	 * mark that stays keeps it from holding anything later.
	 */
	public void cancel(UUID eventId, UUID orderId, long orderNumber) {
		if (!this.processedEvents.add(CONSUMER, eventId) || this.reservations.markCancelled(orderId, orderNumber)) {
			return;
		}
		// The rows of the products before the one of the reservation, as when it was
		// made: two news of the same order then never wait each for the other.
		List<Line> held = this.reservations.unitsHeldBy(orderId);
		Map<UUID, StockItem> items = itemsToChange(held);
		if (!this.reservations.release(orderId)) {
			return;
		}
		for (Line line : held) {
			StockItem item = items.get(line.productId());
			item.release(line.quantity());
			this.stockMovementRepository.save(StockMovement.release(item, line.quantity(), orderId, orderNumber));
		}
	}

	private Map<UUID, StockItem> itemsToChange(Collection<Line> lines) {
		List<UUID> ids = lines.stream().map(Line::productId).toList();
		return this.stockItemRepository.findAllToChange(ids)
			.stream()
			.collect(Collectors.toMap(StockItem::getProductId, Function.identity()));
	}

}
