package br.com.pedimova.inventory.domain.repository;

import br.com.pedimova.inventory.domain.model.ProductCopy;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The columns of stock_item that belong to the masterdata service. Each method is one
 * statement, so an adjustment of the same product at the same time loses nothing: the two
 * write different columns.
 */
@Repository
public class ProductCopies {

	private final JdbcClient jdbcClient;

	ProductCopies(JdbcClient jdbcClient) {
		this.jdbcClient = jdbcClient;
	}

	/**
	 * Keeps the copy, with no units when the product is new. A copy older than the one
	 * already there changes nothing (RN24), and a deleted product does not come back.
	 */
	public void save(ProductCopy product) {
		this.jdbcClient.sql("""
				INSERT INTO stock_item (product_id, sku, name, minimum_stock, active, product_version)
				VALUES (:id, :sku, :name, :minimumStock, :active, :version)
				ON CONFLICT (product_id) DO UPDATE
				SET sku = excluded.sku, name = excluded.name, minimum_stock = excluded.minimum_stock,
				    active = excluded.active, product_version = excluded.product_version
				WHERE stock_item.product_version < excluded.product_version AND stock_item.deleted_at IS NULL
				""").paramSource(product).update();
	}

	/**
	 * Takes the product out of the stock. The row stays, also when the deletion is the
	 * first that is heard of the product: its other news may still be on the way.
	 */
	public void delete(ProductCopy product) {
		this.jdbcClient.sql("""
				INSERT INTO stock_item (product_id, sku, name, minimum_stock, active, product_version, deleted_at)
				VALUES (:id, :sku, :name, :minimumStock, :active, :version, now())
				ON CONFLICT (product_id) DO UPDATE SET deleted_at = now() WHERE stock_item.deleted_at IS NULL
				""").paramSource(product).update();
	}

}
