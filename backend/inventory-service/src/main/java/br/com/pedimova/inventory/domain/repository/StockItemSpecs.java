package br.com.pedimova.inventory.domain.repository;

import java.util.List;
import java.util.UUID;

import br.com.pedimova.inventory.domain.filter.BalanceFilter;
import br.com.pedimova.inventory.domain.model.StockItem;

import org.springframework.data.jpa.domain.Specification;

/**
 * The filters of the list of balances, as Specifications: pieces of a WHERE clause that
 * Spring Data joins with AND. A filter left empty adds nothing.
 */
public final class StockItemSpecs {

	private StockItemSpecs() {
	}

	public static Specification<StockItem> usingFilter(BalanceFilter filter) {
		return Specification.allOf(notDeleted(), text(filter.search()), needsStock(filter.belowMinimum()),
				products(filter.productIds()));
	}

	private static Specification<StockItem> notDeleted() {
		return (root, query, cb) -> cb.isNull(root.get("deletedAt"));
	}

	// Part of the name or of the SKU, accents and capitals aside.
	private static Specification<StockItem> text(String search) {
		if (search == null || search.isBlank()) {
			return Specification.unrestricted();
		}
		String pattern = TextSearch.pattern(search);
		return (root, query, cb) -> cb.or(TextSearch.matches(cb, root.get("name"), pattern),
				TextSearch.matches(cb, root.get("sku"), pattern));
	}

	// Every alert but NORMAL: out of stock needs stock the most, also when the
	// minimum of the product is zero. Not an inactive product: no new order takes
	// it (RN02), so nobody has to buy more of it.
	private static Specification<StockItem> needsStock(boolean belowMinimum) {
		if (!belowMinimum) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> cb.and(cb.isTrue(root.get("active")), cb.or(cb.equal(root.get("available"), 0),
				cb.lessThan(root.get("available"), root.get("minimumStock"))));
	}

	private static Specification<StockItem> products(List<UUID> productIds) {
		if (productIds.isEmpty()) {
			return Specification.unrestricted();
		}
		return (root, query, cb) -> root.get("productId").in(productIds);
	}

}
