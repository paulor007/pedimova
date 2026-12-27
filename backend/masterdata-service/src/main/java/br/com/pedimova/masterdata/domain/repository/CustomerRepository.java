package br.com.pedimova.masterdata.domain.repository;

import java.util.UUID;

import br.com.pedimova.masterdata.domain.model.Customer;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

/**
 * The customers in the database, as ProductRepository does for products: Spring Data
 * writes the implementation, and JpaSpecificationExecutor runs the filters of the list.
 */
public interface CustomerRepository extends JpaRepository<Customer, UUID>, JpaSpecificationExecutor<Customer> {

	/**
	 * Marks the customer as used, once, as ProductRepository does.
	 * @return 1 when this call marked it; 0 when it already was, or does not exist
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query(value = """
			UPDATE customer SET in_use_since = now(), version = version + 1
			WHERE id = :id AND in_use_since IS NULL
			""", nativeQuery = true)
	int markInUse(UUID id);

	/**
	 * Deletes the customer only if it was never used and is still at this version, as
	 * ProductRepository does.
	 * @return 1 when it was deleted; 0 when it was not
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from Customer c where c.id = :id and c.version = :version and c.inUseSince is null")
	int deleteUnused(UUID id, long version);

}
