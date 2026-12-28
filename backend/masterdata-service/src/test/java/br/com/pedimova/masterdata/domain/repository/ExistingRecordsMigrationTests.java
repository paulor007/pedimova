package br.com.pedimova.masterdata.domain.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;

import javax.sql.DataSource;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.postgresql.PostgreSQLContainer;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/*
 * The other tests start from an empty database. A real one already has
 * products and customers when V5 and V6 arrive: they stay as they were, none of
 * them counts as used, since nothing had been able to use them, and the other
 * services are told of each product.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class ExistingRecordsMigrationTests {

	private static final String DATABASE = "before_v5";

	@Autowired
	private PostgreSQLContainer postgres;

	@Autowired
	private JdbcClient jdbc;

	@Test
	void keepsTheRecordsThatWereAlreadyThere() {
		this.jdbc.sql("CREATE DATABASE " + DATABASE).update();
		try {
			DataSource database = database();
			JdbcClient existing = JdbcClient.create(database);
			Flyway.configure().dataSource(database).target("4").load().migrate();
			insertOneOfEach(existing);
			List<Map<String, Object>> products = rows(existing, "product");
			List<Map<String, Object>> customers = rows(existing, "customer");

			Flyway.configure().dataSource(database).load().migrate();

			assertThat(rows(existing, "product")).isEqualTo(products).hasSize(1);
			assertThat(rows(existing, "customer")).isEqualTo(customers).hasSize(1);
			assertThat(existing.sql("""
					SELECT (SELECT count(in_use_since) FROM product) + (SELECT count(in_use_since) FROM customer)
					       + (SELECT count(*) FROM deletion_record)
					""").query(Integer.class).single()).isZero();
			// The product is news to the services that start to listen now.
			assertThat(existing.sql("""
					SELECT count(*) FROM outbox_event e JOIN product p ON e.product = product_news(p)
					WHERE e.type = 'product.created' AND e.published_at IS NULL AND e.product ->> 'sku' = 'ESC-010'
					""").query(Integer.class).single()).isEqualTo(1);
		}
		finally {
			this.jdbc.sql("DROP DATABASE " + DATABASE + " WITH (FORCE)").update();
		}
	}

	private DataSource database() {
		String url = this.postgres.getJdbcUrl().replace("/" + this.postgres.getDatabaseName(), "/" + DATABASE);
		return new DriverManagerDataSource(url, this.postgres.getUsername(), this.postgres.getPassword());
	}

	private static List<Map<String, Object>> rows(JdbcClient jdbc, String table) {
		return jdbc.sql("SELECT id, active, created_at, updated_at, version FROM " + table).query().listOfRows();
	}

	private static void insertOneOfEach(JdbcClient jdbc) {
		jdbc.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock)
				VALUES ('ESC-010', 'Grampeador', '', 'OFFICE', 2590, 0)
				""").update();
		jdbc.sql("""
				INSERT INTO customer (kind, name, document, email, phone, postal_code, street, number,
				                      district, city, state)
				VALUES ('PERSON', 'Maria da Silva', '52998224725', 'maria@example.com', '31998765432', '30130010',
				        'Avenida Afonso Pena', '1500', 'Centro', 'Belo Horizonte', 'MG')
				""").update();
	}

}
