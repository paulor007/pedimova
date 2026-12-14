package br.com.pedimova.masterdata.domain.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.domain.model.Product;
import br.com.pedimova.masterdata.domain.model.ProductCategory;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

/*
 * The entity reads every column of a row written with plain SQL: names,
 * types and the category all line up between Java and the table.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
@Transactional
class ProductRepositoryTests {

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private ProductRepository repository;

	@Test
	void readsEveryColumnOfARow() {
		UUID id = this.jdbc.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock, active)
				VALUES ('ESC-010', 'Grampeador', 'Para até 20 folhas', 'OFFICE', 2590, 3, false)
				RETURNING id
				""").query(UUID.class).single();

		Product product = this.repository.findById(id).orElseThrow();

		assertThat(product.getSku()).isEqualTo("ESC-010");
		assertThat(product.getName()).isEqualTo("Grampeador");
		assertThat(product.getDescription()).isEqualTo("Para até 20 folhas");
		assertThat(product.getCategory()).isEqualTo(ProductCategory.OFFICE);
		assertThat(product.getPriceCents()).isEqualTo(2590);
		assertThat(product.getMinimumStock()).isEqualTo(3);
		assertThat(product.isActive()).isFalse();
		assertThat(product.getCreatedAt()).isNotNull().isEqualTo(product.getUpdatedAt());
		assertThat(product.getVersion()).isZero();
	}

}
