package br.com.pedimova.order.domain.repository;

import java.util.Optional;
import java.util.UUID;

import br.com.pedimova.order.domain.model.Order;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

/**
 * Spring Data writes the implementation.
 */
public interface OrderRepository extends JpaRepository<Order, UUID>, JpaSpecificationExecutor<Order> {

	Optional<Order> findByNumber(long number);

	Optional<Order> findByIdempotencyKey(UUID key);

}
