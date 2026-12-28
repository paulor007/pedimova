package br.com.pedimova.inventory.domain.service;

import java.util.Optional;
import java.util.UUID;

import br.com.pedimova.inventory.core.data.DatabaseConstraints;
import br.com.pedimova.inventory.domain.exception.IdempotencyKeyReusedException;
import br.com.pedimova.inventory.domain.exception.StockItemNotFoundException;
import br.com.pedimova.inventory.domain.model.Account;
import br.com.pedimova.inventory.domain.model.Adjustment;
import br.com.pedimova.inventory.domain.model.StockItem;
import br.com.pedimova.inventory.domain.model.StockMovement;
import br.com.pedimova.inventory.domain.repository.StockItemRepository;
import br.com.pedimova.inventory.domain.repository.StockMovementRepository;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The manual adjustments of the stock (RF09). The first movement of a product asks the
 * masterdata service to register its use, and only then is anything written here (RN17).
 * That call goes over the network, so it is made with no transaction open: this class
 * says where the transaction starts, instead of the annotation of the other services.
 */
@Service
public class StockAdjustmentService {

	private static final String KEY_UNIQUE = "stock_movement_idempotency_key_unique";

	private final StockItemRepository stockItemRepository;

	private final StockMovementRepository stockMovementRepository;

	private final ProductUse productUse;

	private final TransactionTemplate transactionTemplate;

	StockAdjustmentService(StockItemRepository stockItemRepository, StockMovementRepository stockMovementRepository,
			ProductUse productUse, TransactionTemplate transactionTemplate) {
		this.stockItemRepository = stockItemRepository;
		this.stockMovementRepository = stockMovementRepository;
		this.productUse = productUse;
		this.transactionTemplate = transactionTemplate;
	}

	/**
	 * Makes the adjustment, once for each key: asked again with the same key, it answers
	 * the movement already recorded.
	 */
	public StockMovement adjust(UUID key, Adjustment adjustment, Account account) {
		Optional<StockMovement> recorded = recorded(key, adjustment, account);
		if (recorded.isPresent()) {
			return recorded.get();
		}
		UUID productId = adjustment.productId();
		StockItem item = this.stockItemRepository.findByProductIdAndDeletedAtIsNull(productId)
			.orElseThrow(() -> new StockItemNotFoundException(productId));
		// A refusal that is already certain leaves no product marked as used.
		item.check(adjustment);
		if (!item.isUseRegistered()) {
			this.productUse.register(productId);
		}
		return this.transactionTemplate.execute((status) -> record(key, adjustment, account));
	}

	// Everything again, now with the row locked: another request may have changed
	// the balance since, or be this very one, sent twice.
	private StockMovement record(UUID key, Adjustment adjustment, Account account) {
		StockItem item = this.stockItemRepository.findToChange(adjustment.productId())
			.orElseThrow(() -> new StockItemNotFoundException(adjustment.productId()));
		return recorded(key, adjustment, account).orElseGet(() -> {
			item.confirmUse();
			item.adjust(adjustment);
			// The use goes to the table before the movement, whose trigger asks for it.
			this.stockItemRepository.flush();
			return save(new StockMovement(item, adjustment, account, key));
		});
	}

	private Optional<StockMovement> recorded(UUID key, Adjustment adjustment, Account account) {
		Optional<StockMovement> movement = this.stockMovementRepository.findByIdempotencyKey(key);
		if (movement.isPresent() && !movement.get().records(adjustment, account)) {
			throw new IdempotencyKeyReusedException();
		}
		return movement;
	}

	// The same key at the same instant for another product, whose row is another:
	// the database has the last word.
	private StockMovement save(StockMovement movement) {
		try {
			return this.stockMovementRepository.saveAndFlush(movement);
		}
		catch (DataIntegrityViolationException ex) {
			if (DatabaseConstraints.violated(ex, KEY_UNIQUE)) {
				throw new IdempotencyKeyReusedException();
			}
			throw ex;
		}
	}

}
