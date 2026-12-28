package br.com.pedimova.inventory.api.assembler;

import br.com.pedimova.inventory.api.model.MovementModel;
import br.com.pedimova.inventory.api.model.MovementModel.MovementProductModel;
import br.com.pedimova.inventory.domain.model.StockItem;
import br.com.pedimova.inventory.domain.model.StockMovement;

import org.springframework.stereotype.Component;

/**
 * Turns a movement into a line of the history.
 */
@Component
public class MovementModelAssembler {

	public MovementModel toModel(StockMovement movement) {
		StockItem item = movement.getItem();
		return new MovementModel(movement.getId(), movement.getOccurredAt(),
				new MovementProductModel(item.getProductId(), item.getSku(), item.getName()), movement.getKind(),
				movement.getAdjustmentType(), movement.getDirection(), movement.getQuantity(),
				movement.getAvailableAfter(), movement.getReason(), movement.getAccountName(), movement.getOrderId(),
				movement.getOrderNumber());
	}

}
