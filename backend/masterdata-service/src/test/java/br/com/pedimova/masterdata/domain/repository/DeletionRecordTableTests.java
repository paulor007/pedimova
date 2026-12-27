package br.com.pedimova.masterdata.domain.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Map;
import java.util.UUID;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

/*
 * What the database refuses by itself about deletions (RN17), checked with plain SQL:
 * a record in use stays, every deletion is recorded, and the history of deletions only
 * grows. Whatever writes to the tables later, these rules hold.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
@Transactional
class DeletionRecordTableTests {

	@Autowired
	private JdbcClient jdbc;

	@Test
	void recordsTheDeletionOfAProduct() {
		UUID id = insertProduct();

		this.jdbc.sql("DELETE FROM product WHERE id = :id").param("id", id).update();

		assertThat(recordOf(id)).containsEntry("kind", "PRODUCT").containsEntry("sku", "ESC-010");
		assertThat(recordOf(id).get("deleted_at")).isNotNull();
	}

	// Only the id: a name or a document kept here would be the data deleted.
	@Test
	void recordsTheDeletionOfACustomerWithoutPersonalData() {
		UUID id = insertCustomer();

		this.jdbc.sql("DELETE FROM customer WHERE id = :id").param("id", id).update();

		assertThat(recordOf(id)).containsEntry("kind", "CUSTOMER").containsEntry("sku", null);
		assertThat(this.jdbc.sql("SELECT to_jsonb(d)::text FROM deletion_record d WHERE record_id = :id")
			.param("id", id)
			.query(String.class)
			.single()).doesNotContain("52998224725", "Maria", "example");
	}

	// The API names the account before it deletes. A script does not, and its
	// deletion is recorded all the same, with the user of the database.
	@Test
	void recordsADeletionThatDidNotComeFromTheApi() {
		UUID id = insertProduct();

		this.jdbc.sql("DELETE FROM product WHERE id = :id").param("id", id).update();

		assertThat(recordOf(id)).containsEntry("account_id", null).containsEntry("account_name", null);
		assertThat((String) recordOf(id).get("database_user")).isNotBlank();
	}

	// The two go together or not at all: a history that cannot be written
	// takes the deletion back with it.
	@Test
	void deletesNothingWhenItCannotRecordIt() {
		UUID id = insertProduct();
		this.jdbc.sql("ALTER TABLE deletion_record ADD CONSTRAINT always_fails CHECK (false) NOT VALID").update();
		this.jdbc.sql("SAVEPOINT before_the_deletion").update();

		assertRefused("always_fails", "DELETE FROM product");

		this.jdbc.sql("ROLLBACK TO SAVEPOINT before_the_deletion").update();
		assertThat(
				this.jdbc.sql("SELECT count(*) FROM product WHERE id = :id").param("id", id).query(Long.class).single())
			.isEqualTo(1);
	}

	@Test
	void keepsAProductInUse() {
		UUID id = insertProduct();
		use("product", id);

		assertRefused("a product in use cannot be deleted", "DELETE FROM product");
	}

	@Test
	void keepsACustomerInUse() {
		UUID id = insertCustomer();
		use("customer", id);

		assertRefused("a customer in use cannot be deleted", "DELETE FROM customer");
	}

	@ParameterizedTest
	@ValueSource(strings = { "NULL", "now() + interval '1 day'" })
	void neverUndoesTheUseOfAProduct(String value) {
		UUID id = insertProduct();
		use("product", id);

		assertRefused("the use of a product cannot be undone", "UPDATE product SET in_use_since = " + value);
	}

	@Test
	void neverUndoesTheUseOfACustomer() {
		UUID id = insertCustomer();
		use("customer", id);

		assertRefused("the use of a customer cannot be undone", "UPDATE customer SET in_use_since = NULL");
	}

	// TRUNCATE would empty the table without running the triggers of the rows.
	@ParameterizedTest
	@ValueSource(strings = { "product", "customer", "deletion_record" })
	void refusesToTruncate(String table) {
		assertRefused("TRUNCATE on " + table + " is not allowed", "TRUNCATE " + table);
	}

	@Test
	void neverChangesTheHistory() {
		deleteAProduct();

		assertRefused("UPDATE on deletion_record is not allowed", "UPDATE deletion_record SET sku = 'ESC-011'");
	}

	@Test
	void neverErasesTheHistory() {
		deleteAProduct();

		assertRefused("DELETE on deletion_record is not allowed", "DELETE FROM deletion_record");
	}

	@Test
	void takesNoRecordWrittenByHand() {
		assertRefused("INSERT on deletion_record is not allowed",
				"INSERT INTO deletion_record (kind, record_id, sku) VALUES ('PRODUCT', uuidv7(), 'ESC-010')");
	}

	private void deleteAProduct() {
		UUID id = insertProduct();
		this.jdbc.sql("DELETE FROM product WHERE id = :id").param("id", id).update();
	}

	private void use(String table, UUID id) {
		this.jdbc.sql("UPDATE " + table + " SET in_use_since = now() WHERE id = :id").param("id", id).update();
	}

	private Map<String, Object> recordOf(UUID id) {
		return this.jdbc.sql("SELECT * FROM deletion_record WHERE record_id = :id").param("id", id).query().singleRow();
	}

	private UUID insertProduct() {
		return this.jdbc.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock)
				VALUES ('ESC-010', 'Grampeador', '', 'OFFICE', 2590, 0)
				RETURNING id
				""").query(UUID.class).single();
	}

	private UUID insertCustomer() {
		return this.jdbc.sql("""
				INSERT INTO customer (kind, name, document, email, phone, postal_code, street, number,
				                      district, city, state)
				VALUES ('PERSON', 'Maria da Silva', '52998224725', 'maria@example.com', '31998765432', '30130010',
				        'Avenida Afonso Pena', '1500', 'Centro', 'Belo Horizonte', 'MG')
				RETURNING id
				""").query(UUID.class).single();
	}

	// The words of the refusal prove that it came from the expected rule.
	private void assertRefused(String reason, String statement) {
		assertThatThrownBy(() -> this.jdbc.sql(statement).update()).isInstanceOf(DataIntegrityViolationException.class)
			.hasMessageContaining(reason);
	}

}
