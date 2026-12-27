package br.com.pedimova.masterdata.domain.service;

import java.util.UUID;

import br.com.pedimova.masterdata.core.data.DatabaseConstraints;
import br.com.pedimova.masterdata.core.data.DeletionAuthor;
import br.com.pedimova.masterdata.core.data.Paging;
import br.com.pedimova.masterdata.domain.exception.CustomerNotFoundException;
import br.com.pedimova.masterdata.domain.exception.DeletionNotConfirmedException;
import br.com.pedimova.masterdata.domain.exception.DocumentInUseException;
import br.com.pedimova.masterdata.domain.exception.OutdatedVersionException;
import br.com.pedimova.masterdata.domain.exception.RecordInUseException;
import br.com.pedimova.masterdata.domain.filter.CustomerFilter;
import br.com.pedimova.masterdata.domain.filter.CustomerSortColumn;
import br.com.pedimova.masterdata.domain.model.Account;
import br.com.pedimova.masterdata.domain.model.Customer;
import br.com.pedimova.masterdata.domain.model.CustomerData;
import br.com.pedimova.masterdata.domain.repository.CustomerRepository;
import br.com.pedimova.masterdata.domain.repository.CustomerSpecs;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the service does with customers, in the same way as ProductService: the only door
 * of the domain for the API, each method in a transaction, read-only unless it writes.
 */
@Service
@Transactional(readOnly = true)
public class CustomerService {

	private static final String DOCUMENT_UNIQUE = "customer_document_unique";

	private final CustomerRepository customerRepository;

	private final DeletionAuthor deletionAuthor;

	CustomerService(CustomerRepository customerRepository, DeletionAuthor deletionAuthor) {
		this.customerRepository = customerRepository;
		this.deletionAuthor = deletionAuthor;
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

	@Transactional
	public Customer create(CustomerData data) {
		Customer customer = this.customerRepository.save(new Customer(data));
		flush();
		return customer;
	}

	// The client says which version it read; a change over an older one is
	// refused, and @Version refuses the second of two changes made at the
	// same instant over the same version, as with products.
	@Transactional
	public Customer update(UUID id, long versionRead, CustomerData data) {
		Customer customer = findOrFail(id);
		if (customer.getVersion() != versionRead) {
			throw new OutdatedVersionException(versionRead, customer.getVersion());
		}
		customer.update(data);
		flush();
		return customer;
	}

	// A customer already used is deactivated, never deleted (RN17): its orders
	// still point to it. Either state again changes nothing, not even the version.
	@Transactional
	public void activate(UUID id) {
		findOrFail(id).activate();
		this.customerRepository.flush();
	}

	@Transactional
	public void deactivate(UUID id) {
		findOrFail(id).deactivate();
		this.customerRepository.flush();
	}

	/**
	 * Registers that an order is about to use the customer (RN17), with the promises of
	 * ProductService: committed when it returns, harmless to repeat, never undone.
	 */
	@Transactional(propagation = Propagation.REQUIRES_NEW)
	public void registerUse(UUID id) {
		if (this.customerRepository.markInUse(id) == 0 && !this.customerRepository.existsById(id)) {
			throw new CustomerNotFoundException(id);
		}
	}

	/**
	 * Deletes for good a customer that was never used (RN17), as ProductService does,
	 * with the CPF or CNPJ as the confirmation. The history of deletions keeps the id,
	 * never the name nor the document.
	 */
	@Transactional
	public void delete(UUID id, long versionRead, String confirmation, Account account) {
		Customer customer = findDeletable(id, versionRead);
		if (!customer.getDocument().equals(confirmation)) {
			throw new DeletionNotConfirmedException("the document of the customer, without punctuation");
		}
		this.deletionAuthor.set(account.id(), account.name());
		if (this.customerRepository.deleteUnused(id, versionRead) == 0) {
			Customer current = findDeletable(id, versionRead);
			throw new OutdatedVersionException(versionRead, current.getVersion());
		}
	}

	private Customer findDeletable(UUID id, long versionRead) {
		Customer customer = findOrFail(id);
		if (customer.isInUse()) {
			throw new RecordInUseException();
		}
		if (customer.getVersion() != versionRead) {
			throw new OutdatedVersionException(versionRead, customer.getVersion());
		}
		return customer;
	}

	// The database has the last word on a repeated document (RN17): two
	// requests with the same one could both pass a check made before writing.
	private void flush() {
		try {
			this.customerRepository.flush();
		}
		catch (DataIntegrityViolationException ex) {
			if (DatabaseConstraints.violated(ex, DOCUMENT_UNIQUE)) {
				throw new DocumentInUseException();
			}
			throw ex;
		}
	}

}
