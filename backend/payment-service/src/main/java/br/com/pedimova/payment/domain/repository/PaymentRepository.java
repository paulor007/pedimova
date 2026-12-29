package br.com.pedimova.payment.domain.repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import br.com.pedimova.payment.domain.model.Payment;
import jakarta.persistence.LockModeType;
import jakarta.persistence.QueryHint;

import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.QueryHints;

/**
 * Spring Data writes the implementation.
 */
public interface PaymentRepository extends JpaRepository<Payment, UUID>, JpaSpecificationExecutor<Payment> {

	// PostgreSQL: SKIP LOCKED, in the way Hibernate names it.
	String SKIP_LOCKED = "-2";

	Optional<Payment> findByOrderNumber(long orderNumber);

	boolean existsByOrderId(UUID orderId);

	/**
	 * The payment with its row locked until the end of the transaction: an answer of the
	 * provider, a confirmation and a cancellation change it one after the other, and each
	 * decides over what the last one left.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select p from Payment p where p.id = :id")
	Optional<Payment> findByIdToChange(UUID id);

	/** The same, by its order. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select p from Payment p where p.orderId = :orderId")
	Optional<Payment> findByOrderIdToChange(UUID orderId);

	/**
	 * The payments with something to do at the provider, whose time has come and that no
	 * call is dealing with. One that another copy of the service is taking is skipped.
	 * @param labSession the payments of this session of the lab; null for those of the
	 * shop, which are all the others
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@QueryHints(@QueryHint(name = "jakarta.persistence.lock.timeout", value = SKIP_LOCKED))
	@Query("""
			select p from Payment p
			where p.step is not null and p.nextTryAt <= :now and (p.busyUntil is null or p.busyUntil <= :now)
			    and p.labSession is not distinct from :labSession
			order by p.nextTryAt, p.id
			""")
	List<Payment> findWaitingToChange(String labSession, Instant now, Limit limit);

	/**
	 * The sessions of the lab with such payments, the one that waits the longest first.
	 */
	@Query("""
			select p.labSession from Payment p
			where p.step is not null and p.nextTryAt <= :now and (p.busyUntil is null or p.busyUntil <= :now)
			    and p.labSession is not null
			group by p.labSession
			order by min(p.nextTryAt), p.labSession
			""")
	List<String> findLabSessionsWaiting(Instant now, Limit limit);

}
