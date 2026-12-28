package br.com.pedimova.masterdata.domain.service;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import br.com.pedimova.masterdata.domain.exception.RecordsUnavailableException;
import br.com.pedimova.masterdata.domain.model.Customer;
import br.com.pedimova.masterdata.domain.model.OrderRecords;
import br.com.pedimova.masterdata.domain.model.Product;
import br.com.pedimova.masterdata.domain.repository.CustomerRepository;
import br.com.pedimova.masterdata.domain.repository.ProductRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the service of the orders asks before it writes an order (RN17): the customer and
 * the products, checked and marked as used in one transaction. Either all of them are
 * marked, or none is.
 */
@Service
public class OrderRecordsService {

	private final CustomerRepository customerRepository;

	private final ProductRepository productRepository;

	OrderRecordsService(CustomerRepository customerRepository, ProductRepository productRepository) {
		this.customerRepository = customerRepository;
		this.productRepository = productRepository;
	}

	/**
	 * Marks the customer and the products as used and answers them as they are at that
	 * moment. By the time this returns the use is committed, in a transaction of its own,
	 * and none of them can be deleted any more. Repeating is harmless, so a caller that
	 * got no answer tries again. A use registered for an order given up stays: the doubt
	 * always keeps the record.
	 * @throws RecordsUnavailableException when one of them does not exist or is inactive
	 */
	@Transactional(propagation = Propagation.REQUIRES_NEW)
	public OrderRecords take(UUID customerId, Set<UUID> productIds) {
		// Marked first and checked after: from the mark on, the row is held, and a
		// deletion at the same instant waits and is then refused. The exception
		// undoes the marks.
		this.customerRepository.markInUse(customerId);
		this.productRepository.markAllInUse(productIds);

		Customer customer = this.customerRepository.findById(customerId).filter(Customer::isActive).orElse(null);
		List<Product> products = this.productRepository.findAllById(productIds)
			.stream()
			.filter(Product::isActive)
			.toList();

		if (customer == null || products.size() < productIds.size()) {
			Set<UUID> available = products.stream().map(Product::getId).collect(Collectors.toSet());
			throw new RecordsUnavailableException(customer != null,
					productIds.stream().filter((id) -> !available.contains(id)).sorted().toList());
		}
		return new OrderRecords(customer, products);
	}

}
