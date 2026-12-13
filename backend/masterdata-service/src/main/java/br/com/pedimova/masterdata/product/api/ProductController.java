package br.com.pedimova.masterdata.product.api;

import java.util.UUID;

import br.com.pedimova.masterdata.common.PageResponse;
import br.com.pedimova.masterdata.product.domain.ProductCategory;
import br.com.pedimova.masterdata.product.domain.ProductQuery;
import br.com.pedimova.masterdata.product.domain.ProductService;
import br.com.pedimova.masterdata.product.domain.ProductSortColumn;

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
 * values, and this class turns the entities the domain returns into the records the
 * client sees. A value that does not convert, such as category=BOOKS, answers 400 before
 * reaching this class.
 */
@RestController
@RequestMapping("/products")
class ProductController {

	private final ProductService products;

	ProductController(ProductService products) {
		this.products = products;
	}

	@GetMapping
	PageResponse<ProductSummary> list(@RequestParam(required = false) String search,
			@RequestParam(required = false) ProductCategory category, @RequestParam(required = false) Boolean active,
			@RequestParam(defaultValue = "SKU") ProductSortColumn sortColumn,
			@RequestParam(defaultValue = "ASC") Sort.Direction direction, @RequestParam(defaultValue = "1") int page) {
		ProductQuery query = new ProductQuery(search, category, active, sortColumn, direction, page);
		return PageResponse.of(this.products.list(query).map(ProductSummary::from));
	}

	@GetMapping("/{id}")
	ProductDetails get(@PathVariable UUID id) {
		return this.products.find(id)
			.map(ProductDetails::from)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no product with id " + id));
	}

}
