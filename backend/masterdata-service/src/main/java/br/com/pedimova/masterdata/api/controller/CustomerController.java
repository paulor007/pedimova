package br.com.pedimova.masterdata.api.controller;

import java.net.URI;
import java.util.UUID;

import br.com.pedimova.masterdata.api.assembler.CustomerInputDisassembler;
import br.com.pedimova.masterdata.api.assembler.CustomerModelAssembler;
import br.com.pedimova.masterdata.api.assembler.CustomerSummaryModelAssembler;
import br.com.pedimova.masterdata.api.model.CustomerModel;
import br.com.pedimova.masterdata.api.model.CustomerSummaryModel;
import br.com.pedimova.masterdata.api.model.PageModel;
import br.com.pedimova.masterdata.api.model.input.CustomerInput;
import br.com.pedimova.masterdata.core.web.ApiHeaders;
import br.com.pedimova.masterdata.core.web.EntityTags;
import br.com.pedimova.masterdata.domain.filter.CustomerFilter;
import br.com.pedimova.masterdata.domain.filter.CustomerSortColumn;
import br.com.pedimova.masterdata.domain.model.Customer;
import br.com.pedimova.masterdata.domain.service.CustomerService;
import jakarta.validation.Valid;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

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

	private final CustomerInputDisassembler customerInputDisassembler;

	CustomerController(CustomerService customerService, CustomerModelAssembler customerModelAssembler,
			CustomerSummaryModelAssembler customerSummaryModelAssembler,
			CustomerInputDisassembler customerInputDisassembler) {
		this.customerService = customerService;
		this.customerModelAssembler = customerModelAssembler;
		this.customerSummaryModelAssembler = customerSummaryModelAssembler;
		this.customerInputDisassembler = customerInputDisassembler;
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

	// 201 Created, with the address of the new customer in Location, the
	// version in the ETag and the customer in the body. @ResponseStatus
	// repeats the 201 for springdoc, as in ProductController.
	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	ResponseEntity<CustomerModel> create(@RequestBody @Valid CustomerInput input) {
		Customer customer = this.customerService.create(this.customerInputDisassembler.toDomainObject(input));
		URI location = ServletUriComponentsBuilder.fromCurrentRequestUri()
			.path("/{id}")
			.buildAndExpand(customer.getId())
			.toUri();
		return withVersion(ResponseEntity.created(location), customer);
	}

	// A change over the version in If-Match: without it, 428; over a version
	// someone changed since, 412; the fields follow the rules of the creation.
	@PutMapping("/{id}")
	ResponseEntity<CustomerModel> update(@PathVariable UUID id, @RequestBody @Valid CustomerInput input,
			@RequestHeader(HttpHeaders.IF_MATCH) String ifMatch) {
		Customer customer = this.customerService.update(id, EntityTags.versionIn(ifMatch),
				this.customerInputDisassembler.toDomainObject(input));
		return withVersion(ResponseEntity.ok(), customer);
	}

	// The situation is a resource of its own, as for products: PUT puts the
	// customer in the active state, DELETE takes it out, 204 also when it is
	// already there.
	@PutMapping("/{id}/active")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void activate(@PathVariable UUID id) {
		this.customerService.activate(id);
	}

	@DeleteMapping("/{id}/active")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void deactivate(@PathVariable UUID id) {
		this.customerService.deactivate(id);
	}

	// The customer itself goes away only if it was never used (RN17), as with
	// products; the confirmation is the CPF or CNPJ, without punctuation.
	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable UUID id, @RequestHeader(HttpHeaders.IF_MATCH) String ifMatch,
			@RequestHeader(ApiHeaders.DELETION_CONFIRMATION) String confirmation) {
		this.customerService.delete(id, EntityTags.versionIn(ifMatch), confirmation, CurrentAccount.get());
	}

	private ResponseEntity<CustomerModel> withVersion(ResponseEntity.BodyBuilder response, Customer customer) {
		return response.eTag(EntityTags.of(customer.getVersion())).body(this.customerModelAssembler.toModel(customer));
	}

}
