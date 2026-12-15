package br.com.pedimova.masterdata.domain.exception;

public class SkuInUseException extends ValueInUseException {

	public SkuInUseException(String sku) {
		super("sku", "There is already a product with SKU " + sku);
	}

}
