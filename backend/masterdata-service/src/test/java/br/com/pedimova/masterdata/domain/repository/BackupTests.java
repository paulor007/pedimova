package br.com.pedimova.masterdata.domain.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.util.List;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.postgresql.PostgreSQLContainer;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/*
 * A backup is only worth something if it can be restored. pg_restore checks
 * the rules of a table while it fills it, and finds nothing by its bare name
 * meanwhile: a rule that counts on that fails there, and only there.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class BackupTests {

	private static final String ORIGINAL = "backup_original";

	private static final String RESTORED = "backup_restored";

	private static final String FILE = "/tmp/masterdata.dump";

	@Autowired
	private PostgreSQLContainer postgres;

	@Autowired
	private JdbcClient jdbc;

	@BeforeEach
	void createDatabases() {
		this.jdbc.sql("CREATE DATABASE " + ORIGINAL).update();
		this.jdbc.sql("CREATE DATABASE " + RESTORED).update();
	}

	@AfterEach
	void dropDatabases() {
		this.jdbc.sql("DROP DATABASE IF EXISTS " + ORIGINAL + " WITH (FORCE)").update();
		this.jdbc.sql("DROP DATABASE IF EXISTS " + RESTORED + " WITH (FORCE)").update();
	}

	@Test
	void restoresEveryRecordAndEveryRule() throws Exception {
		Flyway.configure().dataSource(database(ORIGINAL)).load().migrate();
		JdbcClient original = JdbcClient.create(database(ORIGINAL));
		insertCustomer(original, "PERSON", "52998224725");
		insertCustomer(original, "COMPANY", "11222333000181");
		insertCustomer(original, "COMPANY", "12ABC34501DE35");
		original.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock)
				VALUES ('ESC-010', 'Grampeador', '', 'OFFICE', 2590, 0)
				""").update();

		run("pg_dump", "--format=custom", "--file=" + FILE, "--username=" + this.postgres.getUsername(), ORIGINAL);
		run("pg_restore", "--exit-on-error", "--username=" + this.postgres.getUsername(), "--dbname=" + RESTORED, FILE);

		JdbcClient restored = JdbcClient.create(database(RESTORED));
		List<String> tables = tables(original);
		assertThat(tables).contains("customer", "product", "outbox_event", "flyway_schema_history");
		assertThat(tables(restored)).isEqualTo(tables);
		for (String table : tables) {
			assertThat(rows(restored, table)).as(table).isEqualTo(rows(original, table));
		}
		assertThat(rows(restored, "customer")).hasSize(3);
		// The rule about the documents came along (RN17).
		assertThatThrownBy(() -> insertCustomer(restored, "PERSON", "52998224724"))
			.isInstanceOf(DataIntegrityViolationException.class)
			.hasMessageContaining("customer_document_valid");
		insertCustomer(restored, "PERSON", "11144477735");
	}

	private DriverManagerDataSource database(String name) {
		String url = this.postgres.getJdbcUrl().replace("/" + this.postgres.getDatabaseName(), "/" + name);
		return new DriverManagerDataSource(url, this.postgres.getUsername(), this.postgres.getPassword());
	}

	private void run(String... command) throws IOException, InterruptedException {
		ExecResult result = this.postgres.execInContainer(command);
		assertThat(result.getExitCode()).as(result.getStderr()).isZero();
	}

	private static List<String> tables(JdbcClient jdbc) {
		return jdbc.sql("SELECT tablename::text FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename")
			.query(String.class)
			.list();
	}

	private static List<String> rows(JdbcClient jdbc, String table) {
		return jdbc.sql("SELECT t::text FROM " + table + " t ORDER BY 1").query(String.class).list();
	}

	private static void insertCustomer(JdbcClient jdbc, String kind, String document) {
		jdbc.sql("""
				INSERT INTO customer (kind, name, document, email, phone, postal_code, street, number,
				                      district, city, state)
				VALUES (:kind, 'Cliente de teste', :document, 'cliente@example.com', '31998765432', '30130010',
				        'Avenida Afonso Pena', '1500', 'Centro', 'Belo Horizonte', 'MG')
				""").param("kind", kind).param("document", document).update();
	}

}
