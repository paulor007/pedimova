package br.com.pedimova.masterdata.domain.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.domain.model.Product;
import br.com.pedimova.masterdata.domain.model.ProductCategory;
import br.com.pedimova.masterdata.domain.model.ProductData;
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

	@Test
	void savesANewProductWithWhatTheDatabaseDecides() {
		Product product = this.repository.saveAndFlush(new Product(stapler()));

		assertThat(product.getId().version()).isEqualTo(7);
		assertThat(product.getName()).isEqualTo("Grampeador");
		assertThat(product.isActive()).isTrue();
		assertThat(product.getVersion()).isZero();
		assertThat(product.getCreatedAt()).isNotNull().isEqualTo(product.getUpdatedAt());
	}

	@Test
	void countsEveryChangeInTheVersion() {
		Product product = this.repository.saveAndFlush(new Product(stapler()));

		product.deactivate();
		this.repository.flush();

		assertThat(product.getVersion()).isEqualTo(1);
	}

	// The DELETE itself looks at the use: the right version is not enough, and
	// it answers 0 rather than leave the refusal to the trigger of the table.
	@Test
	void deletesOnlyWhatWasNeverUsed() {
		Product product = this.repository.saveAndFlush(new Product(stapler()));
		assertThat(this.repository.markInUse(product.getId())).isEqualTo(1);

		assertThat(this.repository.deleteUnused(product.getId(), 1)).isZero();
		assertThat(this.repository.findById(product.getId())).get().returns(true, Product::isInUse);
	}

	// The use goes straight to the row, once, and counts as a change.
	@Test
	void marksTheUseOnlyOnce() {
		Product product = this.repository.saveAndFlush(new Product(stapler()));

		assertThat(this.repository.markInUse(product.getId())).isEqualTo(1);
		assertThat(this.repository.markInUse(product.getId())).isZero();
		assertThat(this.repository.findById(product.getId())).get().returns(1L, Product::getVersion);
	}

	// The spaces around the name show that the entity takes them out.
	private static ProductData stapler() {
		return new ProductData("ESC-010", " Grampeador ", "Para até 20 folhas", ProductCategory.OFFICE, 2590, 3);
	}

}
