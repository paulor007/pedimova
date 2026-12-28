package br.com.pedimova.inventory;

import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Products already in the stock, for the tests that start from them. They go straight to
 * the table; how they get there in real life is the subject of the messaging tests.
 */
public final class Stock {

	private final JdbcClient jdbc;

	public Stock(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** A product as its first news brings it: no units, and never used. */
	public UUID product(String sku, String name, int minimumStock) {
		UUID id = UUID.randomUUID();
		this.jdbc.sql("""
				INSERT INTO stock_item (product_id, sku, name, minimum_stock, active, product_version)
				VALUES (?, ?, ?, ?, true, 0)
				""").params(id, sku, name, minimumStock).update();
		return id;
	}

	/** A product in use, with these units in the warehouse and promised to orders. */
	public UUID product(String sku, String name, int minimumStock, int physical, int reserved) {
		UUID id = product(sku, name, minimumStock);
		this.jdbc
			.sql("UPDATE stock_item SET use_registered_at = now(), physical = ?, reserved = ? WHERE product_id = ?")
			.params(physical, reserved, id)
			.update();
		return id;
	}

}
