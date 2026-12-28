package br.com.pedimova.order.domain.model;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * An order as a person asks for it (RF12): ids and quantities. The names and the prices
 * come from the masterdata service, never from who asks.
 *
 * @param cardToken what the payment provider gave for the card; null for a PIX
 */
public record OrderDraft(UUID customerId, List<Line> lines, PaymentMethod paymentMethod, String cardToken) {

	public OrderDraft {
		lines = List.copyOf(lines);
		if (lines.isEmpty() || lines.stream().map(Line::productId).distinct().count() < lines.size()) {
			throw new IllegalArgumentException("An order has at least one item, and each product once");
		}
		if ((paymentMethod == PaymentMethod.CARD) != (cardToken != null)) {
			throw new IllegalArgumentException("An order by card has the token of the card, and only that one");
		}
	}

	public Set<UUID> productIds() {
		return this.lines.stream().map(Line::productId).collect(Collectors.toUnmodifiableSet());
	}

	/**
	 * A product and how many units of it.
	 */
	public record Line(UUID productId, int quantity) {

		public Line {
			if (quantity < 1) {
				throw new IllegalArgumentException("An item has at least one unit");
			}
		}

	}

}
