package br.com.pedimova.masterdata.domain.repository;

import java.util.Collection;
import java.util.UUID;

import br.com.pedimova.masterdata.domain.model.Product;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

/**
 * Spring Data writes the implementation: findById, count, findAll and the rest come from
 * the two interfaces. JpaSpecificationExecutor adds the queries built from filters at run
 * time.
 */
public interface ProductRepository extends JpaRepository<Product, UUID>, JpaSpecificationExecutor<Product> {

	/**
	 * Marks the product as used, once. The use is a change of the record, so its version
	 * goes up; updated_at does not, since nobody edited it.
	 * @return 1 when this call marked it; 0 when it already was, or does not exist
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query(value = """
			UPDATE product SET in_use_since = now(), version = version + 1
			WHERE id = :id AND in_use_since IS NULL
			""", nativeQuery = true)
	int markInUse(UUID id);

	/**
	 * Marks as used each of the products that was not yet, always in the same order, so
	 * that two orders with the same products never wait for each other.
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query(value = """
			UPDATE product SET in_use_since = now(), version = version + 1
			WHERE id IN (SELECT id FROM product WHERE id IN (:ids) AND in_use_since IS NULL ORDER BY id FOR UPDATE)
			""", nativeQuery = true)
	void markAllInUse(Collection<UUID> ids);

	/**
	 * Deletes the product only if it was never used and is still at this version, both
	 * checked in the statement itself. The deletes inherited from Spring Data check
	 * neither, and are not called (RN17).
	 * @return 1 when it was deleted; 0 when it was not
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from Product p where p.id = :id and p.version = :version and p.inUseSince is null")
	int deleteUnused(UUID id, long version);

}
