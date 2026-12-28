package br.com.pedimova.inventory.domain.model;

import java.util.List;
import java.util.UUID;

/**
 * What the stock needs to know of a new order (RN07).
 *
 * @param number the number people use, such as 1042
 */
public record OrderToReserve(UUID id, long number, List<Line> lines) {

	public OrderToReserve {
		lines = List.copyOf(lines);
		if (lines.isEmpty() || lines.stream().map(Line::productId).distinct().count() < lines.size()) {
			throw new IllegalArgumentException("An order has at least one item, and each product once");
		}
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
