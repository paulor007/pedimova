package br.com.pedimova.order.domain.repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import br.com.pedimova.order.domain.exception.OrderNotFoundException;
import br.com.pedimova.order.domain.exception.OutdatedVersionException;
import br.com.pedimova.order.domain.model.CustomerOrders;
import br.com.pedimova.order.domain.model.Order;
import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

/**
 * Spring Data writes the implementation.
 */
public interface OrderRepository extends JpaRepository<Order, UUID>, JpaSpecificationExecutor<Order> {

	Optional<Order> findByNumber(long number);

	Optional<Order> findByIdempotencyKey(UUID key);

	/**
	 * How many orders each of these customers has; one without orders is left out, and so
	 * are the orders of the lab (RN27).
	 */
	@Query("""
			select new br.com.pedimova.order.domain.model.CustomerOrders(o.customerId, count(o))
			from CustomerOrder o where o.customerId in :customerIds and o.labSession is null
			group by o.customerId
			""")
	List<CustomerOrders> countByCustomer(Collection<UUID> customerIds);

	/**
	 * The order with its row locked until the end of the transaction: a person and the
	 * platform change the same order one after the other, and the second decides over
	 * what the first left.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select o from CustomerOrder o where o.number = :number")
	Optional<Order> findByNumberToChange(long number);

	/**
	 * The same, for a change that a person makes from the screen (RN23).
	 * @param versionRead the version the person was looking at: over any other, nothing
	 * changes
	 */
	default Order findToChangeOver(long number, long versionRead) {
		Order order = findByNumberToChange(number).orElseThrow(() -> new OrderNotFoundException(number));
		if (order.getVersion() != versionRead) {
			throw new OutdatedVersionException(versionRead, order.getVersion());
		}
		return order;
	}

	/** The same, by its id. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select o from CustomerOrder o where o.id = :id")
	Optional<Order> findByIdToChange(UUID id);

}
