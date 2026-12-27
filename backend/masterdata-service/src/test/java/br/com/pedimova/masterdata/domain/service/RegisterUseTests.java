package br.com.pedimova.masterdata.domain.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Map;
import java.util.UUID;

import javax.sql.DataSource;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.domain.exception.CustomerNotFoundException;
import br.com.pedimova.masterdata.domain.exception.ProductNotFoundException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/*
 * What an order or a stock movement counts on before it writes (RN17): when
 * registerUse() returns, the use is already in the database for everyone to
 * see, whatever happens to the caller after that. Nothing here runs inside a
 * transaction of the test, since the commits are the subject.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class RegisterUseTests {

	@Autowired
	private ProductService products;

	@Autowired
	private CustomerService customers;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private DataSource dataSource;

	@Autowired
	private TransactionTemplate transaction;

	// The tables are shared with the other tests of this context. A record in
	// use refuses to go, so its triggers rest for this one transaction.
	@AfterEach
	void removeTheRecords() {
		this.transaction.executeWithoutResult((status) -> {
			this.jdbc.sql("SET LOCAL session_replication_role = replica").update();
			this.jdbc.sql("DELETE FROM product").update();
			this.jdbc.sql("DELETE FROM customer").update();
		});
	}

	// The caller has a transaction open and gives up on its own work: another
	// connection already saw the use before that, and it stays.
	@Test
	void commitsTheUseBeforeItReturns() {
		UUID id = insertProduct();

		this.transaction.executeWithoutResult((status) -> {
			this.products.registerUse(id);

			assertThat(seenByAnotherConnection(id)).isTrue();
			status.setRollbackOnly();
		});

		assertThat(row("product", id).get("in_use_since")).isNotNull();
	}

	// A caller that got no answer asks again: the first use is the one kept,
	// and the version goes up only once.
	@Test
	void changesNothingWhenItIsRepeated() {
		UUID id = insertProduct();
		this.products.registerUse(id);
		Map<String, Object> first = row("product", id);

		this.products.registerUse(id);

		assertThat(first).containsEntry("version", 1L);
		assertThat(row("product", id)).isEqualTo(first);
	}

	@Test
	void doesTheSameForCustomers() {
		UUID id = insertCustomer();

		this.customers.registerUse(id);
		Map<String, Object> first = row("customer", id);
		this.customers.registerUse(id);

		assertThat(first).containsEntry("version", 1L);
		assertThat(first.get("in_use_since")).isNotNull();
		assertThat(row("customer", id)).isEqualTo(first);
	}

	// Without the record there is nothing to use, and the caller writes nothing.
	@Test
	void refusesARecordThatDoesNotExist() {
		assertThatThrownBy(() -> this.products.registerUse(UUID.randomUUID()))
			.isInstanceOf(ProductNotFoundException.class);
		assertThatThrownBy(() -> this.customers.registerUse(UUID.randomUUID()))
			.isInstanceOf(CustomerNotFoundException.class);
	}

	private boolean seenByAnotherConnection(UUID id) {
		try (Connection connection = this.dataSource.getConnection();
				PreparedStatement select = connection
					.prepareStatement("SELECT in_use_since IS NOT NULL FROM product WHERE id = ?")) {
			select.setObject(1, id);
			try (ResultSet result = select.executeQuery()) {
				return result.next() && result.getBoolean(1);
			}
		}
		catch (SQLException ex) {
			throw new IllegalStateException(ex);
		}
	}

	private Map<String, Object> row(String table, UUID id) {
		return this.jdbc.sql("SELECT in_use_since, version, updated_at FROM " + table + " WHERE id = :id")
			.param("id", id)
			.query()
			.singleRow();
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

}
