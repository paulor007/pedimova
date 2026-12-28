package br.com.pedimova.inventory.api.assembler;

import br.com.pedimova.inventory.api.model.BalanceModel;
import br.com.pedimova.inventory.domain.model.StockItem;

import org.springframework.stereotype.Component;

/**
 * Turns the stock of a product into a line of the list of balances.
 */
@Component
public class BalanceModelAssembler {

	public BalanceModel toModel(StockItem item) {
		return new BalanceModel(item.getProductId(), item.getSku(), item.getName(), item.isActive(), item.getPhysical(),
				item.getReserved(), item.getAvailable(), item.getMinimumStock(), item.getAlert());
	}

}
