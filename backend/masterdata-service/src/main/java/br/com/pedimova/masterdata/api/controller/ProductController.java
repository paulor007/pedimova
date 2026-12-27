package br.com.pedimova.masterdata.api.controller;

import java.net.URI;
import java.util.UUID;

import br.com.pedimova.masterdata.api.assembler.ProductInputDisassembler;
import br.com.pedimova.masterdata.api.assembler.ProductModelAssembler;
import br.com.pedimova.masterdata.api.assembler.ProductSummaryModelAssembler;
import br.com.pedimova.masterdata.api.model.PageModel;
import br.com.pedimova.masterdata.api.model.ProductModel;
import br.com.pedimova.masterdata.api.model.ProductSummaryModel;
import br.com.pedimova.masterdata.api.model.input.ProductInput;
import br.com.pedimova.masterdata.core.web.ApiHeaders;
import br.com.pedimova.masterdata.core.web.EntityTags;
import br.com.pedimova.masterdata.domain.filter.ProductFilter;
import br.com.pedimova.masterdata.domain.filter.ProductSortColumn;
import br.com.pedimova.masterdata.domain.model.Product;
import br.com.pedimova.masterdata.domain.model.ProductCategory;
import br.com.pedimova.masterdata.domain.service.ProductService;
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
 * The HTTP routes of products. Spring turns the parameters of the address and the body
 * into Java values, the service reads and writes the products, and the assemblers turn
 * them into the models the client sees. A value that does not convert, such as
 * category=BOOKS, answers 400 before reaching this class.
 */
@RestController
@RequestMapping("/products")
class ProductController {

	private final ProductService productService;

	private final ProductModelAssembler productModelAssembler;

	private final ProductSummaryModelAssembler productSummaryModelAssembler;

	private final ProductInputDisassembler productInputDisassembler;

	ProductController(ProductService productService, ProductModelAssembler productModelAssembler,
			ProductSummaryModelAssembler productSummaryModelAssembler,
			ProductInputDisassembler productInputDisassembler) {
		this.productService = productService;
		this.productModelAssembler = productModelAssembler;
		this.productSummaryModelAssembler = productSummaryModelAssembler;
		this.productInputDisassembler = productInputDisassembler;
	}

	@GetMapping
	PageModel<ProductSummaryModel> list(@RequestParam(required = false) String search,
			@RequestParam(required = false) ProductCategory category, @RequestParam(required = false) Boolean active,
			@RequestParam(defaultValue = "SKU") ProductSortColumn sortColumn,
			@RequestParam(defaultValue = "ASC") Sort.Direction direction, @RequestParam(defaultValue = "1") int page) {
		ProductFilter filter = new ProductFilter(search, category, active);
		Page<Product> products = this.productService.list(filter, sortColumn, direction, page);
		return PageModel.of(products.map(this.productSummaryModelAssembler::toModel));
	}

	// The ETag carries the version, which the edit screen sends back in
	// If-Match when it saves. A read with If-None-Match holding that same tag
	// gets 304, without the body: Spring compares the tags.
	@GetMapping("/{id}")
	ResponseEntity<ProductModel> get(@PathVariable UUID id) {
		return withVersion(ResponseEntity.ok(), this.productService.findOrFail(id));
	}

	// 201 Created, with the address of the new product in Location and the
	// product in the body, as the edit screen will show it. @ResponseStatus
	// repeats the 201 for springdoc, which does not read it from the code and
	// would describe the route as 200.
	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	ResponseEntity<ProductModel> create(@RequestBody @Valid ProductInput input) {
		Product product = this.productService.create(this.productInputDisassembler.toDomainObject(input));
		URI location = ServletUriComponentsBuilder.fromCurrentRequestUri()
			.path("/{id}")
			.buildAndExpand(product.getId())
			.toUri();
		return withVersion(ResponseEntity.created(location), product);
	}

	// A change is made over the version in If-Match, the ETag of the read it
	// started from: without it, 428; over a version someone changed since,
	// 412. The fields follow the same rules as in the creation.
	@PutMapping("/{id}")
	ResponseEntity<ProductModel> update(@PathVariable UUID id, @RequestBody @Valid ProductInput input,
			@RequestHeader(HttpHeaders.IF_MATCH) String ifMatch) {
		Product product = this.productService.update(id, EntityTags.versionIn(ifMatch),
				this.productInputDisassembler.toDomainObject(input));
		return withVersion(ResponseEntity.ok(), product);
	}

	// The situation of a product is a resource of its own: PUT puts the product
	// in the active state, DELETE takes it out. 204, also for a product already
	// in that state. The answer has no ETag, since it is not about the product
	// as a whole: the edit screen reads the product again for the new version.
	@PutMapping("/{id}/active")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void activate(@PathVariable UUID id) {
		this.productService.activate(id);
	}

	@DeleteMapping("/{id}/active")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void deactivate(@PathVariable UUID id) {
		this.productService.deactivate(id);
	}

	// The product itself goes away only if it was never used (RN17): over the
	// version in If-Match and with its SKU in Deletion-Confirmation. The screen
	// asks the person to type it, and the service checks it again, so that a
	// request with the wrong id never deletes another product.
	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable UUID id, @RequestHeader(HttpHeaders.IF_MATCH) String ifMatch,
			@RequestHeader(ApiHeaders.DELETION_CONFIRMATION) String confirmation) {
		this.productService.delete(id, EntityTags.versionIn(ifMatch), confirmation, CurrentAccount.get());
	}

	private ResponseEntity<ProductModel> withVersion(ResponseEntity.BodyBuilder response, Product product) {
		return response.eTag(EntityTags.of(product.getVersion())).body(this.productModelAssembler.toModel(product));
	}

}
