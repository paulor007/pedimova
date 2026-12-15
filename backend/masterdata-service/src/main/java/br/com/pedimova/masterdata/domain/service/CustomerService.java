package br.com.pedimova.masterdata.domain.service;

import java.util.UUID;

import br.com.pedimova.masterdata.core.data.Paging;
import br.com.pedimova.masterdata.domain.exception.CustomerNotFoundException;
import br.com.pedimova.masterdata.domain.filter.CustomerFilter;
import br.com.pedimova.masterdata.domain.filter.CustomerSortColumn;
import br.com.pedimova.masterdata.domain.model.Customer;
import br.com.pedimova.masterdata.domain.repository.CustomerRepository;
import br.com.pedimova.masterdata.domain.repository.CustomerSpecs;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the service does with customers, in the same way as ProductService: the only door
 * of the domain for the API, each method in a transaction, read-only unless it writes.
 */
@Service
@Transactional(readOnly = true)
public class CustomerService {

	private final CustomerRepository customerRepository;

	CustomerService(CustomerRepository customerRepository) {
		this.customerRepository = customerRepository;
	}

	public Customer findOrFail(UUID id) {
		return this.customerRepository.findById(id).orElseThrow(() -> new CustomerNotFoundException(id));
	}

	// Count first, so that a page outside the list reads the nearest one.
	public Page<Customer> list(CustomerFilter filter, CustomerSortColumn sortColumn, Sort.Direction direction,
			int page) {
		Specification<Customer> specification = CustomerSpecs.usingFilter(filter);
		long total = this.customerRepository.count(specification);
		return this.customerRepository.findAll(specification, Paging.request(page, total, sortColumn.sort(direction)));
	}

}
