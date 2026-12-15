package br.com.pedimova.masterdata.api.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.transaction.annotation.Transactional;

/*
 * The customer routes as a client sees them, in the same way as
 * ProductControllerTests: the rows are written with plain SQL inside the
 * transaction of each test, which the request joins, so every test starts
 * from an empty table.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresTestConfiguration.class)
@Transactional
class CustomerControllerTests {

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Test
	void showsEveryFieldOfACustomer() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(this.mvc.get().uri("/customers/{id}", id)).hasStatusOk().bodyJson().isLenientlyEqualTo("""
				{
				  "id": "%s",
				  "kind": "PERSON",
				  "name": "Maria da Silva",
				  "document": "52998224725",
				  "email": "contato@example.com",
				  "phone": "31998765432",
				  "address": {
				    "postalCode": "30130010",
				    "street": "Avenida Afonso Pena",
				    "number": "1500",
				    "complement": null,
				    "district": "Centro",
				    "city": "Belo Horizonte",
				    "state": "MG"
				  },
				  "active": true,
				  "version": 0
				}
				""".formatted(id));
		assertThat(this.mvc.get().uri("/customers/{id}", id)).bodyJson()
			.extractingPath("$.createdAt")
			.asString()
			.endsWith("Z");
	}

	@Test
	void answersNotFoundForAnUnknownCustomer() {
		assertThat(this.mvc.get().uri("/customers/{id}", UUID.randomUUID())).hasStatus(HttpStatus.NOT_FOUND)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.extractingPath("$.status")
			.isEqualTo(404);
	}

	@Test
	void answersBadRequestForAnIdThatIsNotAUuid() {
		assertThat(this.mvc.get().uri("/customers/abc")).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void answersNotModifiedForTheVersionAlreadyRead() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(this.mvc.get().uri("/customers/{id}", id)).hasStatusOk().hasHeader(HttpHeaders.ETAG, "\"0\"");
		assertThat(this.mvc.get().uri("/customers/{id}", id).header(HttpHeaders.IF_NONE_MATCH, "\"0\""))
			.hasStatus(HttpStatus.NOT_MODIFIED)
			.bodyText()
			.isEmpty();
	}

	@Test
	void listsByNameWhenNothingIsAsked() {
		insert("PERSON", "Carla Mendes", "11144477735", true);
		insert("COMPANY", "Armazém Central Ltda", "11222333000181", true);
		insert("PERSON", "Bruno Costa", "39053344705", false);

		assertThat(this.mvc.get().uri("/customers")).hasStatusOk().bodyJson().isLenientlyEqualTo("""
				{ "page": 1, "pageCount": 1, "first": 1, "last": 3, "total": 3 }
				""");
		assertThat(this.mvc.get().uri("/customers")).bodyJson()
			.extractingPath("$.items[*].name")
			.asArray()
			.containsExactly("Armazém Central Ltda", "Bruno Costa", "Carla Mendes");
	}

	@Test
	void sendsOnlyWhatTheListShows() {
		insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(this.mvc.get().uri("/customers")).bodyJson()
			.extractingPath("$.items[0]")
			.asMap()
			.containsOnlyKeys("id", "kind", "name", "document", "email", "phone", "active");
	}

	// Two customers with the same name come in the order of their documents,
	// the other way round when the list is in descending order.
	@Test
	void sortsByNameAndBreaksTiesByDocument() {
		insert("PERSON", "Maria da Silva", "52998224725", true);
		insert("PERSON", "Maria da Silva", "11144477735", true);
		insert("PERSON", "Ana Lima", "39053344705", true);

		assertThat(this.mvc.get().uri("/customers").param("sortColumn", "NAME").param("direction", "DESC")).bodyJson()
			.extractingPath("$.items[*].document")
			.asArray()
			.containsExactly("11144477735", "52998224725", "39053344705");
	}

	@Test
	void findsPartOfTheNameWithoutCaringForAccentsOrCapitals() {
		insert("PERSON", "João Araújo", "52998224725", true);
		insert("PERSON", "Maria da Silva", "11144477735", true);

		assertThat(this.mvc.get().uri("/customers").param("search", "JOAO ARAU")).bodyJson()
			.extractingPath("$.items[*].name")
			.asArray()
			.containsExactly("João Araújo");
	}

	// As a person reads a document: with punctuation, and with the letters of
	// an alphanumeric CNPJ in lowercase.
	@ParameterizedTest
	@ValueSource(strings = { "529.982", "52998224725", "529.982.247-25" })
	void findsPartOfACpfWithOrWithoutPunctuation(String search) {
		insert("PERSON", "Maria da Silva", "52998224725", true);
		insert("PERSON", "Carla Mendes", "11144477735", true);

		assertThat(this.mvc.get().uri("/customers").param("search", search)).bodyJson()
			.extractingPath("$.items[*].document")
			.asArray()
			.containsExactly("52998224725");
	}

	@Test
	void findsPartOfAnAlphanumericCnpj() {
		insert("COMPANY", "Comercial Horizonte Ltda", "12ABC34501DE35", true);
		insert("COMPANY", "Armazém Central Ltda", "11222333000181", true);

		assertThat(this.mvc.get().uri("/customers").param("search", "12.abc.345")).bodyJson()
			.extractingPath("$.items[*].document")
			.asArray()
			.containsExactly("12ABC34501DE35");
	}

	@Test
	void takesWildcardsAsPlainText() {
		insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(this.mvc.get().uri("/customers").param("search", "%")).bodyJson()
			.extractingPath("$.total")
			.isEqualTo(0);
	}

	@Test
	void filtersByActive() {
		insert("PERSON", "Maria da Silva", "52998224725", true);
		insert("PERSON", "Carla Mendes", "11144477735", false);

		assertThat(this.mvc.get().uri("/customers").param("active", "false")).bodyJson()
			.extractingPath("$.items[*].name")
			.asArray()
			.containsExactly("Carla Mendes");
	}

	@Test
	void cutsPagesOfTwenty() {
		insertMany(21);

		assertThat(this.mvc.get().uri("/customers").param("page", "2")).bodyJson().isLenientlyEqualTo("""
				{ "page": 2, "pageCount": 2, "first": 21, "last": 21, "total": 21 }
				""");
	}

	@Test
	void answersBadRequestForAnUnknownSortColumn() {
		assertThat(this.mvc.get().uri("/customers").param("sortColumn", "EMAIL")).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	// A customer with the address of every test; the kind, the name, the
	// document and the situation vary.
	private UUID insert(String kind, String name, String document, boolean active) {
		return this.jdbc.sql("""
				INSERT INTO customer (kind, name, document, email, phone, postal_code, street, number,
				                      district, city, state, active)
				VALUES (:kind, :name, :document, 'contato@example.com', '31998765432', '30130010',
				        'Avenida Afonso Pena', '1500', 'Centro', 'Belo Horizonte', 'MG', :active)
				RETURNING id
				""")
			.param("kind", kind)
			.param("name", name)
			.param("document", document)
			.param("active", active)
			.query(UUID.class)
			.single();
	}

	// Cliente 01 to Cliente 21, each with a CPF of its own: the check digits
	// come from the function of the table itself.
	private void insertMany(int count) {
		this.jdbc.sql("""
				INSERT INTO customer (kind, name, document, email, phone, postal_code, street, number,
				                      district, city, state)
				SELECT 'PERSON', 'Cliente ' || lpad(n::text, 2, '0'), cpf, 'contato@example.com',
				       '31998765432', '30130010', 'Avenida Afonso Pena', '1500', 'Centro',
				       'Belo Horizonte', 'MG'
				FROM generate_series(1, :count) AS n,
				     LATERAL (SELECT '100200' || lpad(n::text, 3, '0') AS base) AS b,
				     LATERAL (SELECT base || document_check_digit(base, ARRAY[10, 9, 8, 7, 6, 5, 4, 3, 2])
				              AS partial) AS p,
				     LATERAL (SELECT partial || document_check_digit(partial,
				              ARRAY[11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) AS cpf) AS c
				""").param("count", count).update();
	}

}
