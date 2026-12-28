package br.com.pedimova.masterdata.api.controller;

import br.com.pedimova.masterdata.api.assembler.OrderRecordsModelAssembler;
import br.com.pedimova.masterdata.api.model.OrderRecordsModel;
import br.com.pedimova.masterdata.api.model.input.OrderRecordsInput;
import br.com.pedimova.masterdata.domain.service.OrderRecordsService;
import jakarta.validation.Valid;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Where the service of the orders asks for the customer and the products of a new order
 * (RN17). It writes the order only after the 200, which says that all of them exist, are
 * active and are committed as used; a 422 says which are not, and that nothing was
 * marked. Repeating is harmless. As the other internal routes, it is not in the
 * description of the API.
 */
@RestController
@RequestMapping("/internal/order-records")
class OrderRecordsController {

	private final OrderRecordsService orderRecordsService;

	private final OrderRecordsModelAssembler orderRecordsModelAssembler;

	OrderRecordsController(OrderRecordsService orderRecordsService,
			OrderRecordsModelAssembler orderRecordsModelAssembler) {
		this.orderRecordsService = orderRecordsService;
		this.orderRecordsModelAssembler = orderRecordsModelAssembler;
	}

	@PostMapping
	OrderRecordsModel take(@RequestBody @Valid OrderRecordsInput input) {
		return this.orderRecordsModelAssembler
			.toModel(this.orderRecordsService.take(input.customerId(), input.productIds()));
	}

}
