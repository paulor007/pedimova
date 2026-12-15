package br.com.pedimova.masterdata.domain.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

/*
 * The rules that the customer table enforces by itself, checked with plain
 * SQL against a real PostgreSQL, as ProductTableTests does for products. The
 * documents are the same as in CustomerKindTests: the table and the Java
 * code agree on which ones add up.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
@Transactional
class CustomerTableTests {

	@Autowired
	private JdbcClient jdbc;

	@Test
	void fillsInWhatTheDatabaseDecides() {
		insert(person());

		Map<String, Object> row = this.jdbc.sql("""
				SELECT id, active, version, created_at, updated_at
				FROM customer WHERE document = '52998224725'
				""").query().singleRow();

		assertThat(((UUID) row.get("id")).version()).isEqualTo(7);
		assertThat(row).containsEntry("active", true).containsEntry("version", 0L);
		assertThat(row.get("created_at")).isNotNull().isEqualTo(row.get("updated_at"));
	}

	@ParameterizedTest
	@ValueSource(strings = { "52998224725", "11144477735", "39053344705", "12345678909", "98765432100" })
	void acceptsTheCpfOfAPerson(String cpf) {
		insert(with(person(), "document", cpf));

		assertThat(count()).isOne();
	}

	@ParameterizedTest
	@ValueSource(strings = { "11222333000181", "33000448000164", "00000000E08G12", "12ABC34501DE35", "AB12CD34000184" })
	void acceptsTheCnpjOfACompany(String cnpj) {
		insert(with(company(), "document", cnpj));

		assertThat(count()).isOne();
	}

	// The CNPJs show that a person never takes one, even a valid one.
	@ParameterizedTest
	@ValueSource(strings = { "52998224724", "52998224735", "11111111111", "00000000000", "5299822472", "529982247250",
			"529.982.247-25", "5299822472A", "11222333000181" })
	void rejectsADocumentThatIsNotTheCpfOfAPerson(String document) {
		assertViolates("customer_document_valid", () -> insert(with(person(), "document", document)));
	}

	@ParameterizedTest
	@ValueSource(strings = { "11222333000182", "11222333000191", "00000000E08G13", "00000000e08g12", "00000000E08G1A",
			"00000000000000", "11111111111111", "11.222.333/0001-81", "1122233300018", "52998224725" })
	void rejectsADocumentThatIsNotTheCnpjOfACompany(String document) {
		assertViolates("customer_document_valid", () -> insert(with(company(), "document", document)));
	}

	@Test
	void rejectsARepeatedDocument() {
		insert(person());

		assertViolates("customer_document_unique",
				() -> insert(with(with(person(), "name", "Maria Souza"), "email", "souza@example.com")));
	}

	@ParameterizedTest
	@MethodSource("valuesOutsideTheRules")
	void rejectsAValueOutsideTheRules(String column, String value, String constraint) {
		assertViolates(constraint, () -> insert(with(person(), column, value)));
	}

	static Stream<Arguments> valuesOutsideTheRules() {
		return Stream.of(Arguments.of("kind", "PEOPLE", "customer_kind_valid"),
				Arguments.of("name", "   ", "customer_name_not_blank"),
				Arguments.of("name", "a".repeat(151), "customer_name_max_length"),
				Arguments.of("email", "maria.example.com", "customer_email_valid"),
				Arguments.of("email", "maria @example.com", "customer_email_valid"),
				Arguments.of("email", "maria@silva@example.com", "customer_email_valid"),
				Arguments.of("email", "a".repeat(243) + "@example.com", "customer_email_max_length"),
				Arguments.of("phone", "(31) 99876-5432", "customer_phone_pattern"),
				Arguments.of("phone", "319987654", "customer_phone_pattern"),
				Arguments.of("phone", "319987654321", "customer_phone_pattern"),
				Arguments.of("postal_code", "30130-010", "customer_postal_code_pattern"),
				Arguments.of("postal_code", "3013001", "customer_postal_code_pattern"),
				Arguments.of("street", " ", "customer_street_not_blank"),
				Arguments.of("street", "a".repeat(121), "customer_street_max_length"),
				Arguments.of("number", "", "customer_number_not_blank"),
				Arguments.of("number", "1".repeat(21), "customer_number_max_length"),
				Arguments.of("complement", "  ", "customer_complement_not_blank"),
				Arguments.of("complement", "a".repeat(61), "customer_complement_max_length"),
				Arguments.of("district", " ", "customer_district_not_blank"),
				Arguments.of("district", "a".repeat(81), "customer_district_max_length"),
				Arguments.of("city", " ", "customer_city_not_blank"),
				Arguments.of("city", "a".repeat(81), "customer_city_max_length"),
				Arguments.of("state", "XX", "customer_state_valid"),
				Arguments.of("state", "mg", "customer_state_valid"));
	}

	// The complement is the only optional field of the address.
	@Test
	void acceptsACustomerWithoutAComplement() {
		insert(with(person(), "complement", null));

		assertThat(count()).isOne();
	}

	@Test
	void rejectsACustomerWithoutAnEmail() {
		assertViolates("null value in column \"email\"", () -> insert(with(person(), "email", null)));
	}

	@Test
	void rejectsAnUpdateDatedBeforeTheCreation() {
		insert(person());

		assertViolates("customer_updated_after_created", () -> this.jdbc.sql("""
				UPDATE customer SET updated_at = created_at - interval '1 second'
				WHERE document = '52998224725'
				""").update());
	}

	private static Map<String, Object> person() {
		Map<String, Object> row = new LinkedHashMap<>();
		row.put("kind", "PERSON");
		row.put("name", "Maria da Silva");
		row.put("document", "52998224725");
		row.put("email", "maria@example.com");
		row.put("phone", "31998765432");
		row.put("postal_code", "30130010");
		row.put("street", "Avenida Afonso Pena");
		row.put("number", "1500");
		row.put("complement", "Apto 301");
		row.put("district", "Centro");
		row.put("city", "Belo Horizonte");
		row.put("state", "MG");
		return row;
	}

	private static Map<String, Object> company() {
		Map<String, Object> row = person();
		row.put("kind", "COMPANY");
		row.put("name", "Comercial Horizonte Ltda");
		row.put("document", "11222333000181");
		row.put("email", "compras@example.com");
		return row;
	}

	// The same row with one column changed.
	private static Map<String, Object> with(Map<String, Object> row, String column, Object value) {
		Map<String, Object> changed = new LinkedHashMap<>(row);
		changed.put(column, value);
		return changed;
	}

	private void insert(Map<String, Object> row) {
		String columns = String.join(", ", row.keySet());
		String values = row.keySet().stream().map((column) -> ":" + column).collect(Collectors.joining(", "));
		JdbcClient.StatementSpec insert = this.jdbc
			.sql("INSERT INTO customer (" + columns + ") VALUES (" + values + ")");
		for (Map.Entry<String, Object> column : row.entrySet()) {
			insert = insert.param(column.getKey(), column.getValue());
		}
		insert.update();
	}

	private long count() {
		return this.jdbc.sql("SELECT count(*) FROM customer").query(Long.class).single();
	}

	// The constraint name in the message proves that the row was refused
	// for the expected reason, and not for another one.
	private static void assertViolates(String reason, ThrowingCallable statement) {
		assertThatThrownBy(statement).isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining(reason);
	}

}
