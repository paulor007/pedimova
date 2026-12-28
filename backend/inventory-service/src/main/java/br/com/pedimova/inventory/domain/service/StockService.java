package br.com.pedimova.inventory.domain.service;

import java.util.UUID;

import br.com.pedimova.inventory.core.data.Paging;
import br.com.pedimova.inventory.domain.exception.StockItemNotFoundException;
import br.com.pedimova.inventory.domain.filter.BalanceFilter;
import br.com.pedimova.inventory.domain.filter.BalanceSortColumn;
import br.com.pedimova.inventory.domain.model.StockItem;
import br.com.pedimova.inventory.domain.model.StockMovement;
import br.com.pedimova.inventory.domain.repository.StockItemRepository;
import br.com.pedimova.inventory.domain.repository.StockItemSpecs;
import br.com.pedimova.inventory.domain.repository.StockMovementRepository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the screens read of the stock. Whatever a response needs is loaded before the
 * method ends, because nothing reaches the database after that (open-in-view is off).
 */
@Service
@Transactional(readOnly = true)
public class StockService {

	private final StockItemRepository stockItemRepository;

	private final StockMovementRepository stockMovementRepository;

	StockService(StockItemRepository stockItemRepository, StockMovementRepository stockMovementRepository) {
		this.stockItemRepository = stockItemRepository;
		this.stockMovementRepository = stockMovementRepository;
	}

	public StockItem findOrFail(UUID productId) {
		return this.stockItemRepository.findByProductIdAndDeletedAtIsNull(productId)
			.orElseThrow(() -> new StockItemNotFoundException(productId));
	}

	// Count first, so that a page outside the list reads the nearest one.
	public Page<StockItem> balances(BalanceFilter filter, BalanceSortColumn sortColumn, Sort.Direction direction,
			int page) {
		Specification<StockItem> specification = StockItemSpecs.usingFilter(filter);
		long total = this.stockItemRepository.count(specification);
		return this.stockItemRepository.findAll(specification, Paging.request(page, total, sortColumn.sort(direction)));
	}

	/**
	 * The history of the stock, in the order it was recorded.
	 * @param productId the history of one product; null for that of all
	 */
	public Page<StockMovement> movements(UUID productId, Sort.Direction direction, int page) {
		Sort sort = Sort.by(direction, "position");
		if (productId == null) {
			return this.stockMovementRepository
				.findAll(Paging.request(page, this.stockMovementRepository.count(), sort));
		}
		long total = this.stockMovementRepository.countByItemProductId(productId);
		return this.stockMovementRepository.findByItemProductId(productId, Paging.request(page, total, sort));
	}

}
