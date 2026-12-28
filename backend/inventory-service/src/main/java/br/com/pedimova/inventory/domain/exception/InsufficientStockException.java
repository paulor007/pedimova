package br.com.pedimova.inventory.domain.exception;

/**
 * There are not as many units available as the adjustment takes out (RN06, RN09).
 */
public class InsufficientStockException extends BusinessException {

	public InsufficientStockException() {
		super("There are not that many units available");
	}

}
