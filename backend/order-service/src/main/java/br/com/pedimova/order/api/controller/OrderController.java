package br.com.pedimova.order.api.controller;

import java.net.URI;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import br.com.pedimova.order.api.assembler.OrderModelAssembler;
import br.com.pedimova.order.api.model.CustomerOrdersModel;
import br.com.pedimova.order.api.model.OrderIndicatorsModel;
import br.com.pedimova.order.api.model.OrderModel;
import br.com.pedimova.order.api.model.OrderSummaryModel;
import br.com.pedimova.order.api.model.PageModel;
import br.com.pedimova.order.api.model.input.CancellationInput;
import br.com.pedimova.order.api.model.input.OrderInput;
import br.com.pedimova.order.api.model.input.ShipmentInput;
import br.com.pedimova.order.core.data.Paging;
import br.com.pedimova.order.core.security.AccessProfile;
import br.com.pedimova.order.core.tracing.LabSession;
import br.com.pedimova.order.core.web.ApiHeaders;
import br.com.pedimova.order.core.web.EntityTags;
import br.com.pedimova.order.domain.filter.OrderFilter;
import br.com.pedimova.order.domain.filter.OrderSortColumn;
import br.com.pedimova.order.domain.model.Account;
import br.com.pedimova.order.domain.model.Order;
import br.com.pedimova.order.domain.model.OrderStatus;
import br.com.pedimova.order.domain.service.OrderCancellationService;
import br.com.pedimova.order.domain.service.OrderCreationService;
import br.com.pedimova.order.domain.service.OrderDeliveryService;
import br.com.pedimova.order.domain.service.OrderService;
import io.opentelemetry.api.trace.Span;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;

import org.springframework.data.domain.Sort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

/**
 * The HTTP routes of the orders (T03 to T06). An order goes by its number, the one people
 * use and see in the address of the screen (RN05). A value that does not convert, such as
 * status=LOST, answers 400 before reaching this class.
 */
@RestController
@RequestMapping("/orders")
class OrderController {

	private final OrderService orderService;

	private final OrderCreationService orderCreationService;

	private final OrderCancellationService orderCancellationService;

	private final OrderDeliveryService orderDeliveryService;

	private final OrderModelAssembler orderModelAssembler;

	OrderController(OrderService orderService, OrderCreationService orderCreationService,
			OrderCancellationService orderCancellationService, OrderDeliveryService orderDeliveryService,
			OrderModelAssembler orderModelAssembler) {
		this.orderService = orderService;
		this.orderCreationService = orderCreationService;
		this.orderCancellationService = orderCancellationService;
		this.orderDeliveryService = orderDeliveryService;
		this.orderModelAssembler = orderModelAssembler;
	}

	// status, repeated, asks for the orders in any of the situations.
	@GetMapping
	PageModel<OrderSummaryModel> list(@RequestParam(required = false) String search,
			@RequestParam(required = false) Set<OrderStatus> status, @RequestParam(required = false) UUID customerId,
			@RequestParam(required = false) Instant createdFrom, @RequestParam(required = false) Instant createdBefore,
			@RequestParam(required = false) Boolean lab, @RequestParam(required = false) String labSession,
			@RequestParam(defaultValue = "CREATED_AT") OrderSortColumn sortColumn,
			@RequestParam(defaultValue = "DESC") Sort.Direction direction, @RequestParam(defaultValue = "1") int page) {
		OrderFilter filter = new OrderFilter(search, status, customerId, createdFrom, createdBefore, lab, labSession);
		return PageModel
			.of(this.orderService.list(filter, sortColumn, direction, page).map(this.orderModelAssembler::toSummary));
	}

	// The numbers of the panel, for the orders created in the period, and of a customer,
	// for all of theirs. The filters are those of the list: each number is a list one can
	// open. The orders of the lab stay out: their faults are made on purpose (RN27).
	@GetMapping("/indicators")
	OrderIndicatorsModel indicators(@RequestParam(required = false) UUID customerId,
			@RequestParam(required = false) Instant createdFrom,
			@RequestParam(required = false) Instant createdBefore) {
		OrderFilter filter = new OrderFilter(null, null, customerId, createdFrom, createdBefore, false, null);
		return this.orderModelAssembler.toModel(this.orderService.indicators(filter));
	}

	// customerId, repeated, asks for as many customers as fit in one page of their list.
	@GetMapping("/customers")
	List<CustomerOrdersModel> countByCustomer(@RequestParam @Size(max = Paging.ROWS_PER_PAGE) Set<UUID> customerId) {
		return this.orderService.countByCustomer(customerId).stream().map(this.orderModelAssembler::toModel).toList();
	}

	// The ETag carries the version, which a change of the order sends back in
	// If-Match. A read with If-None-Match holding that same tag gets 304, without
	// the body: the screen that follows an order asks often and receives little.
	@GetMapping("/{number}")
	ResponseEntity<OrderModel> get(@PathVariable long number) {
		return withVersion(ResponseEntity.ok(), this.orderService.findOrFail(number));
	}

	// The client makes a key for each order and sends the same one when it asks
	// again, after an answer that never came: the answer is then the order already
	// created, and not a second one (RN12). @ResponseStatus repeats the 201 for
	// springdoc, which does not read it from the code. The lab belongs to the ADMIN
	// profile: with any other, the order is an ordinary one.
	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	ResponseEntity<OrderModel> create(@RequestHeader(ApiHeaders.IDEMPOTENCY_KEY) UUID key,
			@RequestBody @Valid OrderInput input) {
		Account account = CurrentAccount.get();
		String labSession = (account.profile() == AccessProfile.ADMIN) ? LabSession.current() : null;
		Order order = this.orderCreationService.create(key, input.toDraft(), account, labSession);
		nameTheTraceAfter(order);
		URI location = ServletUriComponentsBuilder.fromCurrentRequestUri()
			.path("/{number}")
			.buildAndExpand(order.getNumber())
			.toUri();
		return withVersion(ResponseEntity.created(location), order);
	}

	// The cancellation of an order, which it has at most once. It is made over the
	// version in If-Match, the ETag of the read it started from: without it, 428;
	// over an order that went on since, 412.
	@PostMapping("/{number}/cancellation")
	ResponseEntity<OrderModel> cancel(@PathVariable long number, @RequestHeader(HttpHeaders.IF_MATCH) String ifMatch,
			@RequestBody @Valid CancellationInput input) {
		return changed(this.orderCancellationService.cancel(number, EntityTags.versionIn(ifMatch), input.reason(),
				CurrentAccount.get()));
	}

	// The three steps of a paid order to the customer, each of which it takes at most
	// once. They are made over the version in If-Match, as the cancellation is.
	@PostMapping("/{number}/picking")
	ResponseEntity<OrderModel> startPicking(@PathVariable long number,
			@RequestHeader(HttpHeaders.IF_MATCH) String ifMatch) {
		return changed(
				this.orderDeliveryService.startPicking(number, EntityTags.versionIn(ifMatch), CurrentAccount.get()));
	}

	@PostMapping("/{number}/shipment")
	ResponseEntity<OrderModel> ship(@PathVariable long number, @RequestHeader(HttpHeaders.IF_MATCH) String ifMatch,
			@RequestBody @Valid ShipmentInput input) {
		return changed(this.orderDeliveryService.ship(number, EntityTags.versionIn(ifMatch), input.trackingCode(),
				CurrentAccount.get()));
	}

	@PostMapping("/{number}/delivery")
	ResponseEntity<OrderModel> confirmDelivery(@PathVariable long number,
			@RequestHeader(HttpHeaders.IF_MATCH) String ifMatch) {
		return changed(
				this.orderDeliveryService.confirmDelivery(number, EntityTags.versionIn(ifMatch), CurrentAccount.get()));
	}

	private ResponseEntity<OrderModel> changed(Order order) {
		nameTheTraceAfter(order);
		return withVersion(ResponseEntity.ok(), order);
	}

	// Jaeger finds by this number the traces that changed the order, which is what
	// the screen of the order links to. The reads of it stay out of that search.
	private static void nameTheTraceAfter(Order order) {
		Span.current().setAttribute("pedimova.order.number", order.getNumber());
	}

	private ResponseEntity<OrderModel> withVersion(ResponseEntity.BodyBuilder response, Order order) {
		return response.eTag(EntityTags.of(order.getVersion())).body(this.orderModelAssembler.toModel(order));
	}

}
