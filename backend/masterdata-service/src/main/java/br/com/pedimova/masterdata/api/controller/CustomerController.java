package br.com.pedimova.masterdata.api.controller;

import java.util.UUID;

import br.com.pedimova.masterdata.api.assembler.CustomerModelAssembler;
import br.com.pedimova.masterdata.api.assembler.CustomerSummaryModelAssembler;
import br.com.pedimova.masterdata.api.model.CustomerModel;
import br.com.pedimova.masterdata.api.model.CustomerSummaryModel;
import br.com.pedimova.masterdata.api.model.PageModel;
import br.com.pedimova.masterdata.core.web.EntityTags;
import br.com.pedimova.masterdata.domain.filter.CustomerFilter;
import br.com.pedimova.masterdata.domain.filter.CustomerSortColumn;
import br.com.pedimova.masterdata.domain.model.Customer;
import br.com.pedimova.masterdata.domain.service.CustomerService;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The HTTP routes of customers, with the same conventions as those of products: pages of
 * 20, the version in the ETag and problem+json for every error.
 */
@RestController
@RequestMapping("/customers")
class CustomerController {

	private final CustomerService customerService;

	private final CustomerModelAssembler customerModelAssembler;

	private final CustomerSummaryModelAssembler customerSummaryModelAssembler;

	CustomerController(CustomerService customerService, CustomerModelAssembler customerModelAssembler,
			CustomerSummaryModelAssembler customerSummaryModelAssembler) {
		this.customerService = customerService;
		this.customerModelAssembler = customerModelAssembler;
		this.customerSummaryModelAssembler = customerSummaryModelAssembler;
	}

	@GetMapping
	PageModel<CustomerSummaryModel> list(@RequestParam(required = false) String search,
			@RequestParam(required = false) Boolean active,
			@RequestParam(defaultValue = "NAME") CustomerSortColumn sortColumn,
			@RequestParam(defaultValue = "ASC") Sort.Direction direction, @RequestParam(defaultValue = "1") int page) {
		Page<Customer> customers = this.customerService.list(new CustomerFilter(search, active), sortColumn, direction,
				page);
		return PageModel.of(customers.map(this.customerSummaryModelAssembler::toModel));
	}

	// The ETag carries the version, as for products: If-None-Match with the
	// same tag gets 304, and a change sends it back in If-Match.
	@GetMapping("/{id}")
	ResponseEntity<CustomerModel> get(@PathVariable UUID id) {
		return withVersion(ResponseEntity.ok(), this.customerService.findOrFail(id));
	}

	private ResponseEntity<CustomerModel> withVersion(ResponseEntity.BodyBuilder response, Customer customer) {
		return response.eTag(EntityTags.of(customer.getVersion())).body(this.customerModelAssembler.toModel(customer));
	}

}
