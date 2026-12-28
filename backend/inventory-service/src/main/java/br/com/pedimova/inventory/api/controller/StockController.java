package br.com.pedimova.inventory.api.controller;

import java.util.List;
import java.util.UUID;

import br.com.pedimova.inventory.api.assembler.BalanceModelAssembler;
import br.com.pedimova.inventory.api.assembler.MovementModelAssembler;
import br.com.pedimova.inventory.api.model.BalanceModel;
import br.com.pedimova.inventory.api.model.MovementModel;
import br.com.pedimova.inventory.api.model.PageModel;
import br.com.pedimova.inventory.api.model.input.AdjustmentInput;
import br.com.pedimova.inventory.core.data.Paging;
import br.com.pedimova.inventory.core.web.ApiHeaders;
import br.com.pedimova.inventory.domain.filter.BalanceFilter;
import br.com.pedimova.inventory.domain.filter.BalanceSortColumn;
import br.com.pedimova.inventory.domain.service.StockAdjustmentService;
import br.com.pedimova.inventory.domain.service.StockService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;

import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The HTTP routes of the stock (T11). A value that does not convert, such as
 * sortColumn=COLOR, answers 400 before reaching this class.
 */
@RestController
@RequestMapping("/stock")
class StockController {

	private final StockService stockService;

	private final StockAdjustmentService stockAdjustmentService;

	private final BalanceModelAssembler balanceModelAssembler;

	private final MovementModelAssembler movementModelAssembler;

	StockController(StockService stockService, StockAdjustmentService stockAdjustmentService,
			BalanceModelAssembler balanceModelAssembler, MovementModelAssembler movementModelAssembler) {
		this.stockService = stockService;
		this.stockAdjustmentService = stockAdjustmentService;
		this.balanceModelAssembler = balanceModelAssembler;
		this.movementModelAssembler = movementModelAssembler;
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

	@GetMapping("/movements")
	PageModel<MovementModel> movements(@RequestParam(required = false) UUID productId,
			@RequestParam(defaultValue = "DESC") Sort.Direction direction, @RequestParam(defaultValue = "1") int page) {
		return PageModel
			.of(this.stockService.movements(productId, direction, page).map(this.movementModelAssembler::toModel));
	}

	// The client makes a key for each adjustment and sends the same one when it
	// asks again, after an answer that never came: the answer is then the
	// movement already recorded, and not a second one.
	@PostMapping("/adjustments")
	@ResponseStatus(HttpStatus.CREATED)
	MovementModel adjust(@RequestHeader(ApiHeaders.IDEMPOTENCY_KEY) UUID key,
			@RequestBody @Valid AdjustmentInput input) {
		return this.movementModelAssembler
			.toModel(this.stockAdjustmentService.adjust(key, input.toAdjustment(), CurrentAccount.get()));
	}

}
