package br.com.pedimova.inventory.domain.repository;

import java.util.Optional;
import java.util.UUID;

import br.com.pedimova.inventory.domain.model.StockMovement;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Spring Data writes the implementation. Each movement is read with its product, in one
 * query.
 */
public interface StockMovementRepository extends JpaRepository<StockMovement, UUID> {

	@EntityGraph(attributePaths = "item")
	Optional<StockMovement> findByIdempotencyKey(UUID key);

	@Override
	@EntityGraph(attributePaths = "item")
	Page<StockMovement> findAll(Pageable pageable);

	@EntityGraph(attributePaths = "item")
	Page<StockMovement> findByItemProductId(UUID productId, Pageable pageable);

	long countByItemProductId(UUID productId);

}
