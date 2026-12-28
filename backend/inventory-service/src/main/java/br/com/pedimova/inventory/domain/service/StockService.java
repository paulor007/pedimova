package br.com.pedimova.inventory.domain.service;

import java.util.UUID;

import br.com.pedimova.inventory.core.data.Paging;
import br.com.pedimova.inventory.domain.exception.StockItemNotFoundException;
import br.com.pedimova.inventory.domain.filter.BalanceFilter;
import br.com.pedimova.inventory.domain.filter.BalanceSortColumn;
import br.com.pedimova.inventory.domain.model.StockItem;
import br.com.pedimova.inventory.domain.repository.StockItemRepository;
import br.com.pedimova.inventory.domain.repository.StockItemSpecs;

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

	StockService(StockItemRepository stockItemRepository) {
		this.stockItemRepository = stockItemRepository;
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

}
