package br.com.pedimova.masterdata.api.controller;

import java.util.UUID;

import br.com.pedimova.masterdata.domain.service.ProductService;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Where the other services register that they are about to use a product (RN17). The
 * caller writes its own record only after the 204, which says that the use is committed
 * and the product stays; a 404 says there is no such product, and nothing may be written.
 * Repeating is harmless. These routes are not in the description of the API, which is for
 * the screens.
 */
@RestController
@RequestMapping("/internal/products")
class UseController {

	private final ProductService productService;

	UseController(ProductService productService) {
		this.productService = productService;
	}

	@PutMapping("/{id}/use")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void registerUse(@PathVariable UUID id) {
		this.productService.registerUse(id);
	}

}
