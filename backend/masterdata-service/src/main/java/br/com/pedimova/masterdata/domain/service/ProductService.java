package br.com.pedimova.masterdata.domain.service;

import java.util.UUID;

import br.com.pedimova.masterdata.core.data.Paging;
import br.com.pedimova.masterdata.domain.exception.OutdatedVersionException;
import br.com.pedimova.masterdata.domain.exception.ProductNotFoundException;
import br.com.pedimova.masterdata.domain.exception.SkuInUseException;
import br.com.pedimova.masterdata.domain.filter.ProductFilter;
import br.com.pedimova.masterdata.domain.filter.ProductSortColumn;
import br.com.pedimova.masterdata.domain.model.Product;
import br.com.pedimova.masterdata.domain.model.ProductData;
import br.com.pedimova.masterdata.domain.repository.ProductRepository;
import br.com.pedimova.masterdata.domain.repository.ProductSpecs;
import org.hibernate.exception.ConstraintViolationException;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the service does with products: the only door of the domain for the API. Every
 * method runs in a transaction, read-only unless it writes; whatever a response needs is
 * loaded before it ends, because nothing reaches the database after that (open-in-view is
 * off).
 */
@Service
@Transactional(readOnly = true)
public class ProductService {

	private static final String SKU_UNIQUE = "product_sku_unique";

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

	@Transactional
	public Product create(ProductData data) {
		Product product = this.productRepository.save(new Product(data));
		flush(product);
		return product;
	}

	// The client says which version it read. If someone changed the product
	// since, the change is refused, so that it does not erase the other one
	// unseen. Two changes over the same version at the same instant both pass
	// this check; @Version refuses the second when it is written.
	@Transactional
	public Product update(UUID id, long versionRead, ProductData data) {
		Product product = findOrFail(id);
		if (product.getVersion() != versionRead) {
			throw new OutdatedVersionException(versionRead, product.getVersion());
		}
		product.update(data);
		flush(product);
		return product;
	}

	// Products are deactivated, never deleted (RN17): the orders that have one
	// keep it. Repeating either is harmless: a product already in that state
	// is not written again, and keeps its version. The write goes now, as in
	// the other changes, so that losing to another one at the same instant
	// is refused inside the method.
	@Transactional
	public void activate(UUID id) {
		findOrFail(id).activate();
		this.productRepository.flush();
	}

	@Transactional
	public void deactivate(UUID id) {
		findOrFail(id).deactivate();
		this.productRepository.flush();
	}

	// The database has the last word on a repeated SKU: two requests with the
	// same SKU could both pass a check made before writing. Sending the change
	// now, inside the method, turns the refusal into an answer.
	private void flush(Product product) {
		try {
			this.productRepository.flush();
		}
		catch (DataIntegrityViolationException ex) {
			if (violates(ex, SKU_UNIQUE)) {
				throw new SkuInUseException(product.getSku());
			}
			throw ex;
		}
	}

	private static boolean violates(DataIntegrityViolationException ex, String constraint) {
		return ex.getCause() instanceof ConstraintViolationException violation
				&& constraint.equals(violation.getConstraintName());
	}

}
