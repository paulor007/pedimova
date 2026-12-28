package br.com.pedimova.inventory.domain.repository;

import java.util.Optional;
import java.util.UUID;

import br.com.pedimova.inventory.domain.model.StockItem;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

/**
 * Spring Data writes the implementation. A deleted product keeps its row, so a product is
 * looked for with the method below, and never by its id alone.
 */
public interface StockItemRepository extends JpaRepository<StockItem, UUID>, JpaSpecificationExecutor<StockItem> {

	Optional<StockItem> findByProductIdAndDeletedAtIsNull(UUID productId);

}
