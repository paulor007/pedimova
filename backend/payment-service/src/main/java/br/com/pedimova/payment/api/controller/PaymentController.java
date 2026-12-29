package br.com.pedimova.payment.api.controller;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

import br.com.pedimova.payment.api.assembler.PaymentModelAssembler;
import br.com.pedimova.payment.api.model.PageModel;
import br.com.pedimova.payment.api.model.PaymentModel;
import br.com.pedimova.payment.api.model.PaymentSummaryModel;
import br.com.pedimova.payment.domain.filter.PaymentFilter;
import br.com.pedimova.payment.domain.filter.PaymentSortColumn;
import br.com.pedimova.payment.domain.model.PaymentMethod;
import br.com.pedimova.payment.domain.model.PaymentStatus;
import br.com.pedimova.payment.domain.service.PaymentService;

import org.springframework.data.domain.Sort;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * What the screens read of the payments (T06, T12 and T13). Nothing is changed from here:
 * a payment follows its order and the provider. A value that does not convert, such as
 * status=LOST, answers 400 before reaching this class.
 */
@RestController
@RequestMapping("/payments")
class PaymentController {

	private final PaymentService paymentService;

	private final PaymentModelAssembler paymentModelAssembler;

	PaymentController(PaymentService paymentService, PaymentModelAssembler paymentModelAssembler) {
		this.paymentService = paymentService;
		this.paymentModelAssembler = paymentModelAssembler;
	}

	// status and method, repeated, ask for the payments in any of them.
	@GetMapping
	PageModel<PaymentSummaryModel> list(@RequestParam(required = false) Set<PaymentStatus> status,
			@RequestParam(required = false) Set<PaymentMethod> method,
			@RequestParam(required = false) Instant createdFrom, @RequestParam(required = false) Instant createdBefore,
			@RequestParam(required = false) Boolean lab, @RequestParam(required = false) String labSession,
			@RequestParam(defaultValue = "CREATED_AT") PaymentSortColumn sortColumn,
			@RequestParam(defaultValue = "DESC") Sort.Direction direction, @RequestParam(defaultValue = "1") int page) {
		PaymentFilter filter = new PaymentFilter(status, method, createdFrom, createdBefore, lab, labSession);
		return PageModel.of(this.paymentService.list(filter, sortColumn, direction, page)
			.map(this.paymentModelAssembler::toSummary));
	}

	@GetMapping("/{id}")
	PaymentModel get(@PathVariable UUID id) {
		return this.paymentModelAssembler.toModel(this.paymentService.findOrFail(id));
	}

	// The screen of an order knows its number, and not the id of its payment.
	@GetMapping("/orders/{orderNumber}")
	PaymentModel getOfOrder(@PathVariable long orderNumber) {
		return this.paymentModelAssembler.toModel(this.paymentService.findOfOrderOrFail(orderNumber));
	}

}
