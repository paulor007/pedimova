package br.com.pedimova.inventory.domain.repository;

import java.util.Optional;
import java.util.UUID;

import br.com.pedimova.inventory.domain.model.StockItem;
import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

/**
 * Spring Data writes the implementation. A deleted product keeps its row, so a product is
 * looked for with the method below, and never by its id alone.
 */
public interface StockItemRepository extends JpaRepository<StockItem, UUID>, JpaSpecificationExecutor<StockItem> {

	Optional<StockItem> findByProductIdAndDeletedAtIsNull(UUID productId);

	/**
	 * The product with its row locked until the end of the transaction: two changes of
	 * the same balance go one after the other, and the second starts from what the first
	 * left.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select i from StockItem i where i.productId = :productId and i.deletedAt is null")
	Optional<StockItem> findToChange(UUID productId);

}
