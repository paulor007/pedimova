package br.com.pedimova.masterdata.domain.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Map;
import java.util.UUID;

import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

import br.com.pedimova.masterdata.PostgresTestConfiguration;

/*
 * The rules that the product table enforces by itself, checked with plain
 * SQL against a real PostgreSQL. Whatever writes to the table later, these
 * rules hold. Each test runs in a transaction that is rolled back at the
 * end, so no test sees the rows of another.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
@Transactional
class ProductTableTests {

	@Autowired
	private JdbcClient jdbc;

	@Test
	void fillsInWhatTheDatabaseDecides() {
		insert("COZ-001", "Panela de pressão", "KITCHEN", 18990, 5);

		Map<String, Object> row = jdbc.sql("""
				SELECT id, active, version, created_at, updated_at
				FROM product WHERE sku = 'COZ-001'
				""").query().singleRow();

		assertThat(((UUID) row.get("id")).version()).isEqualTo(7);
		assertThat(row).containsEntry("active", true).containsEntry("version", 0L);
		assertThat(row.get("created_at")).isNotNull().isEqualTo(row.get("updated_at"));
	}

	@Test
	void rejectsARepeatedSku() {
		insert("COZ-001", "Panela de pressão", "KITCHEN", 18990, 5);

		assertViolates("product_sku_unique", () -> insert("COZ-001", "Frigideira", "KITCHEN", 7990, 5));
	}

	@Test
	void rejectsABlankSku() {
		assertViolates("product_sku_not_blank", () -> insert("   ", "Panela de pressão", "KITCHEN", 18990, 5));
	}

	@Test
	void rejectsABlankName() {
		assertViolates("product_name_not_blank", () -> insert("COZ-001", "", "KITCHEN", 18990, 5));
	}

	@Test
	void rejectsAProductWithoutAName() {
		assertViolates("null value in column \"name\"", () -> jdbc.sql("""
				INSERT INTO product (sku, description, category, price_cents, minimum_stock)
				VALUES ('COZ-001', '', 'KITCHEN', 18990, 5)
				""").update());
	}

	@Test
	void rejectsAnUnknownCategory() {
		assertViolates("product_category_valid", () -> insert("COZ-001", "Panela de pressão", "BOOKS", 18990, 5));
	}

	@Test
	void rejectsANegativePrice() {
		assertViolates("product_price_not_negative", () -> insert("COZ-001", "Panela de pressão", "KITCHEN", -1, 5));
	}

	@Test
	void rejectsANegativeMinimumStock() {
		assertViolates("product_minimum_stock_not_negative",
				() -> insert("COZ-001", "Panela de pressão", "KITCHEN", 18990, -1));
	}

	@Test
	void rejectsAnUpdateDatedBeforeTheCreation() {
		insert("COZ-001", "Panela de pressão", "KITCHEN", 18990, 5);

		assertViolates("product_updated_after_created", () -> jdbc.sql("""
				UPDATE product SET updated_at = created_at - interval '1 second'
				WHERE sku = 'COZ-001'
				""").update());
	}

	@Test
	void rejectsASkuOutsideThePattern() {
		assertViolates("product_sku_pattern", () -> insert("coz-001", "Panela de pressão", "KITCHEN", 18990, 5));
	}

	@Test
	void rejectsASkuLongerThan32Characters() {
		assertViolates("product_sku_max_length", () -> insert("A".repeat(33), "Panela", "KITCHEN", 18990, 5));
	}

	@Test
	void rejectsANameLongerThan120Characters() {
		assertViolates("product_name_max_length", () -> insert("COZ-001", "a".repeat(121), "KITCHEN", 18990, 5));
	}

	@Test
	void rejectsADescriptionLongerThan2000Characters() {
		assertViolates("product_description_max_length", () -> jdbc.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock)
				VALUES ('COZ-001', 'Panela de pressão', :description, 'KITCHEN', 18990, 5)
				""").param("description", "a".repeat(2001)).update());
	}

	private void insert(String sku, String name, String category, long priceCents, int minimumStock) {
		jdbc.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock)
				VALUES (:sku, :name, '', :category, :priceCents, :minimumStock)
				""")
			.param("sku", sku)
			.param("name", name)
			.param("category", category)
			.param("priceCents", priceCents)
			.param("minimumStock", minimumStock)
			.update();
	}

	// The constraint name in the message proves that the row was refused
	// for the expected reason, and not for another one.
	private static void assertViolates(String reason, ThrowingCallable statement) {
		assertThatThrownBy(statement).isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining(reason);
	}

}
