package br.com.pedimova.inventory.api.controller;

import java.util.List;
import java.util.UUID;

import br.com.pedimova.inventory.api.assembler.BalanceModelAssembler;
import br.com.pedimova.inventory.api.model.BalanceModel;
import br.com.pedimova.inventory.api.model.PageModel;
import br.com.pedimova.inventory.core.data.Paging;
import br.com.pedimova.inventory.domain.filter.BalanceFilter;
import br.com.pedimova.inventory.domain.filter.BalanceSortColumn;
import br.com.pedimova.inventory.domain.service.StockService;
import jakarta.validation.constraints.Size;

import org.springframework.data.domain.Sort;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The HTTP routes of the stock (T11). A value that does not convert, such as
 * sortColumn=COLOR, answers 400 before reaching this class.
 */
@RestController
@RequestMapping("/stock")
class StockController {

	private final StockService stockService;

	private final BalanceModelAssembler balanceModelAssembler;

	StockController(StockService stockService, BalanceModelAssembler balanceModelAssembler) {
		this.stockService = stockService;
		this.balanceModelAssembler = balanceModelAssembler;
	}

	// productId, repeated, asks for the balances of some products, as many as
	// fit in one page: the product list shows what is available of each.
	@GetMapping("/balances")
	PageModel<BalanceModel> balances(@RequestParam(required = false) String search,
			@RequestParam(defaultValue = "false") boolean belowMinimum,
			@RequestParam(required = false) @Size(max = Paging.ROWS_PER_PAGE) List<UUID> productId,
			@RequestParam(defaultValue = "SKU") BalanceSortColumn sortColumn,
			@RequestParam(defaultValue = "ASC") Sort.Direction direction, @RequestParam(defaultValue = "1") int page) {
		BalanceFilter filter = new BalanceFilter(search, belowMinimum, productId);
		return PageModel.of(this.stockService.balances(filter, sortColumn, direction, page)
			.map(this.balanceModelAssembler::toModel));
	}

	@GetMapping("/balances/{productId}")
	BalanceModel balance(@PathVariable UUID productId) {
		return this.balanceModelAssembler.toModel(this.stockService.findOrFail(productId));
	}

}
