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
import br.com.pedimova.masterdata.domain.filter.ProductFilter;
import br.com.pedimova.masterdata.domain.filter.ProductSortColumn;
import br.com.pedimova.masterdata.domain.model.Product;
import br.com.pedimova.masterdata.domain.model.ProductCategory;
import br.com.pedimova.masterdata.domain.service.ProductService;
import jakarta.validation.Valid;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

/**
 * The HTTP routes of products. Spring turns the parameters of the address into Java
 * values, the service reads the products, and the assemblers turn them into the models
 * the client sees. A value that does not convert, such as category=BOOKS, answers 400
 * before reaching this class.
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

	@GetMapping("/{id}")
	ProductModel get(@PathVariable UUID id) {
		return this.productModelAssembler.toModel(this.productService.findOrFail(id));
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
		return ResponseEntity.created(location).body(this.productModelAssembler.toModel(product));
	}

}
