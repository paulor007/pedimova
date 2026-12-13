package br.com.pedimova.masterdata.product.domain;

import java.util.Optional;
import java.util.UUID;

import br.com.pedimova.masterdata.common.Paging;

import org.springframework.data.domain.Page;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the service does with products: the only door of the domain for the API. Every
 * method runs in a read-only transaction; whatever a response needs is loaded before it
 * ends, because nothing reaches the database after that (open-in-view is off).
 */
@Service
@Transactional(readOnly = true)
public class ProductService {

	private final ProductRepository repository;

	ProductService(ProductRepository repository) {
		this.repository = repository;
	}

	public Optional<Product> find(UUID id) {
		return this.repository.findById(id);
	}

	// Count first, so that a page outside the list reads the nearest one.
	public Page<Product> list(ProductQuery query) {
		Specification<Product> filters = ProductFilters.of(query);
		long total = this.repository.count(filters);
		return this.repository.findAll(filters, Paging.request(query.page(), total, query.order()));
	}

}
