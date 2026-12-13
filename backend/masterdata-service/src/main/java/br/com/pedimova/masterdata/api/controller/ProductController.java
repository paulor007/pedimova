package br.com.pedimova.masterdata.api.controller;

import java.util.UUID;

import br.com.pedimova.masterdata.api.assembler.ProductModelAssembler;
import br.com.pedimova.masterdata.api.assembler.ProductSummaryModelAssembler;
import br.com.pedimova.masterdata.api.model.PageModel;
import br.com.pedimova.masterdata.api.model.ProductModel;
import br.com.pedimova.masterdata.api.model.ProductSummaryModel;
import br.com.pedimova.masterdata.domain.filter.ProductFilter;
import br.com.pedimova.masterdata.domain.filter.ProductSortColumn;
import br.com.pedimova.masterdata.domain.model.Product;
import br.com.pedimova.masterdata.domain.model.ProductCategory;
import br.com.pedimova.masterdata.domain.service.ProductService;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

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

	ProductController(ProductService productService, ProductModelAssembler productModelAssembler,
			ProductSummaryModelAssembler productSummaryModelAssembler) {
		this.productService = productService;
		this.productModelAssembler = productModelAssembler;
		this.productSummaryModelAssembler = productSummaryModelAssembler;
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
		return this.productService.find(id)
			.map(this.productModelAssembler::toModel)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no product with id " + id));
	}

}
