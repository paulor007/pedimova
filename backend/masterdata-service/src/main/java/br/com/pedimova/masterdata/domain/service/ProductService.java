package br.com.pedimova.masterdata.domain.service;

import java.util.UUID;

import br.com.pedimova.masterdata.core.data.Paging;
import br.com.pedimova.masterdata.domain.exception.ProductNotFoundException;
import br.com.pedimova.masterdata.domain.filter.ProductFilter;
import br.com.pedimova.masterdata.domain.filter.ProductSortColumn;
import br.com.pedimova.masterdata.domain.model.Product;
import br.com.pedimova.masterdata.domain.repository.ProductRepository;
import br.com.pedimova.masterdata.domain.repository.ProductSpecs;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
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

	private final ProductRepository productRepository;

	ProductService(ProductRepository productRepository) {
		this.productRepository = productRepository;
	}

	public Product findOrFail(UUID id) {
		return this.productRepository.findById(id).orElseThrow(() -> new ProductNotFoundException(id));
	}

	// Count first, so that a page outside the list reads the nearest one.
	public Page<Product> list(ProductFilter filter, ProductSortColumn sortColumn, Sort.Direction direction, int page) {
		Specification<Product> specification = ProductSpecs.usingFilter(filter);
		long total = this.productRepository.count(specification);
		return this.productRepository.findAll(specification, Paging.request(page, total, sortColumn.sort(direction)));
	}

}
