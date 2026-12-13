package br.com.pedimova.masterdata.product.api;

import java.util.UUID;

import br.com.pedimova.masterdata.product.domain.ProductService;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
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

	@GetMapping("/{id}")
	ProductDetails get(@PathVariable UUID id) {
		return this.products.find(id)
			.map(ProductDetails::from)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "There is no product with id " + id));
	}

}
