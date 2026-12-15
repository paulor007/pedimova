package br.com.pedimova.masterdata.api.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.domain.model.ProductCategory;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MockMvcTester.MockMvcRequestBuilder;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.annotation.Transactional;

/*
 * The product routes as a client sees them: request in, status and JSON
 * out. The rows are written with plain SQL inside the transaction of each
 * test, which the request joins, so every test starts from an empty table.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresTestConfiguration.class)
@Transactional
class ProductControllerTests {

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Test
	void showsEveryFieldOfAProduct() {
		UUID id = insert("COZ-001", "Panela de pressão", ProductCategory.KITCHEN, 18990, true);

		assertThat(this.mvc.get().uri("/products/{id}", id)).hasStatusOk().bodyJson().isLenientlyEqualTo("""
				{
				  "id": "%s",
				  "sku": "COZ-001",
				  "name": "Panela de pressão",
				  "description": "",
				  "category": "KITCHEN",
				  "priceCents": 18990,
				  "minimumStock": 0,
				  "active": true,
				  "version": 0
				}
				""".formatted(id));
		assertThat(this.mvc.get().uri("/products/{id}", id)).bodyJson()
			.extractingPath("$.createdAt")
			.asString()
			.endsWith("Z");
	}

	@Test
	void answersNotFoundForAnUnknownProduct() {
		assertThat(this.mvc.get().uri("/products/{id}", UUID.randomUUID())).hasStatus(HttpStatus.NOT_FOUND)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.extractingPath("$.status")
			.isEqualTo(404);
	}

	@Test
	void answersBadRequestForAnIdThatIsNotAUuid() {
		assertThat(this.mvc.get().uri("/products/abc")).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void listsBySkuWhenNothingIsAsked() {
		insert("C-3", "Copo", ProductCategory.KITCHEN, 900, true);
		insert("A-1", "Apontador", ProductCategory.OFFICE, 300, true);
		insert("B-2", "Balde", ProductCategory.CLEANING, 2500, true);

		assertThat(this.mvc.get().uri("/products")).hasStatusOk().bodyJson().isLenientlyEqualTo("""
				{ "page": 1, "pageCount": 1, "first": 1, "last": 3, "total": 3 }
				""");
		assertThat(this.mvc.get().uri("/products")).bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("A-1", "B-2", "C-3");
	}

	@Test
	void sendsOnlyWhatTheListShows() {
		insert("A-1", "Apontador", ProductCategory.OFFICE, 300, true);

		assertThat(this.mvc.get().uri("/products")).bodyJson()
			.extractingPath("$.items[0]")
			.asMap()
			.containsOnlyKeys("id", "sku", "name", "category", "priceCents", "active");
	}

	@Test
	void cutsPagesOfTwenty() {
		insertMany(21);

		assertThat(this.mvc.get().uri("/products").param("page", "2")).bodyJson().isLenientlyEqualTo("""
				{ "page": 2, "pageCount": 2, "first": 21, "last": 21, "total": 21 }
				""");
	}

	@Test
	void showsTheLastPageForAPagePastTheEnd() {
		insertMany(21);

		assertThat(this.mvc.get().uri("/products").param("page", "9")).bodyJson().isLenientlyEqualTo("""
				{ "page": 2, "first": 21, "last": 21 }
				""");
	}

	@Test
	void showsTheFirstPageForAPageBeforeTheStart() {
		insertMany(21);

		assertThat(this.mvc.get().uri("/products").param("page", "0")).bodyJson().isLenientlyEqualTo("""
				{ "page": 1, "first": 1, "last": 20 }
				""");
	}

	@Test
	void findsPartOfTheNameWithoutCaringForAccentsOrCapitals() {
		insert("COZ-001", "Panela de pressão", ProductCategory.KITCHEN, 18990, true);
		insert("ESC-001", "Caneta azul", ProductCategory.OFFICE, 250, true);

		assertThat(this.mvc.get().uri("/products").param("search", "PRESSAO")).bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("COZ-001");
	}

	@Test
	void findsPartOfTheSku() {
		insert("COZ-001", "Panela de pressão", ProductCategory.KITCHEN, 18990, true);
		insert("ESC-001", "Caneta azul", ProductCategory.OFFICE, 250, true);

		assertThat(this.mvc.get().uri("/products").param("search", "esc-0")).bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("ESC-001");
	}

	@Test
	void takesWildcardsAsPlainText() {
		insert("COZ-001", "Panela de pressão", ProductCategory.KITCHEN, 18990, true);

		assertThat(this.mvc.get().uri("/products").param("search", "%")).bodyJson()
			.extractingPath("$.total")
			.isEqualTo(0);
	}

	@Test
	void filtersByCategoryAndActive() {
		insert("COZ-001", "Panela", ProductCategory.KITCHEN, 18990, true);
		insert("COZ-002", "Frigideira", ProductCategory.KITCHEN, 7990, false);
		insert("ESC-001", "Caneta", ProductCategory.OFFICE, 250, true);

		assertThat(this.mvc.get().uri("/products").param("category", "KITCHEN").param("active", "true")).bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("COZ-001");
	}

	@Test
	void sortsByPriceAndBreaksTiesBySku() {
		insert("B-2", "Balde", ProductCategory.CLEANING, 500, true);
		insert("A-1", "Apontador", ProductCategory.OFFICE, 500, true);
		insert("C-3", "Copo", ProductCategory.KITCHEN, 900, true);

		assertThat(this.mvc.get().uri("/products").param("sortColumn", "PRICE").param("direction", "DESC")).bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("C-3", "A-1", "B-2");
	}

	@Test
	void answersBadRequestForAnUnknownCategory() {
		assertThat(this.mvc.get().uri("/products").param("category", "BOOKS")).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void createsAProductAndAnswersWhereItIs() {
		MvcTestResult created = postProduct(product("ESC-010", " Grampeador ")).exchange();

		assertThat(created).hasStatus(HttpStatus.CREATED).bodyJson().isLenientlyEqualTo("""
				{ "sku": "ESC-010", "name": "Grampeador", "active": true, "version": 0 }
				""");
		String location = created.getResponse().getHeader(HttpHeaders.LOCATION);
		assertThat(location).matches("http://localhost/products/[0-9a-f-]{36}");
		assertThat(this.mvc.get().uri(location)).hasStatusOk().bodyJson().extractingPath("$.sku").isEqualTo("ESC-010");
	}

	@Test
	void refusesARepeatedSku() {
		insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(postProduct(product("ESC-010", "Outro grampeador"))).hasStatus(HttpStatus.CONFLICT)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "errors": [ { "pointer": "#/sku", "code": "Unique" } ] }
					""");
	}

	@Test
	void listsEveryFieldLeftOut() {
		assertThat(postProduct("{}")).hasStatus(HttpStatus.BAD_REQUEST)
			.bodyJson()
			.extractingPath("$.errors[*].pointer")
			.asArray()
			.containsExactly("#/category", "#/description", "#/minimumStock", "#/name", "#/priceCents", "#/sku");
	}

	@Test
	void checksTheFormatOfEachField() {
		String body = """
				{ "sku": "esc 10", "name": "%s", "description": "", "category": "OFFICE",
				  "priceCents": -1, "minimumStock": -1 }
				""".formatted("a".repeat(121));

		assertThat(postProduct(body)).hasStatus(HttpStatus.BAD_REQUEST).bodyJson().isLenientlyEqualTo("""
				{ "errors": [
				  { "pointer": "#/minimumStock", "code": "PositiveOrZero" },
				  { "pointer": "#/name", "code": "Size" },
				  { "pointer": "#/priceCents", "code": "PositiveOrZero" },
				  { "pointer": "#/sku", "code": "Pattern" } ] }
				""");
	}

	@Test
	void refusesACategoryOutsideTheList() {
		String body = product("ESC-010", "Grampeador").replace("OFFICE", "BOOKS");

		assertThat(postProduct(body)).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	// A price in reais where cents are expected: refused, not cut to 25 cents.
	@Test
	void refusesAFractionOfACent() {
		String body = product("ESC-010", "Grampeador").replace("2590", "25.90");

		assertThat(postProduct(body)).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	private UUID insert(String sku, String name, ProductCategory category, long priceCents, boolean active) {
		return this.jdbc.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock, active)
				VALUES (:sku, :name, '', :category, :priceCents, 0, :active)
				RETURNING id
				""")
			.param("sku", sku)
			.param("name", name)
			.param("category", category.name())
			.param("priceCents", priceCents)
			.param("active", active)
			.query(UUID.class)
			.single();
	}

	// The body of a create or of a change; the tests vary the SKU and the name.
	private static String product(String sku, String name) {
		return """
				{
				  "sku": "%s",
				  "name": "%s",
				  "description": "Para até 20 folhas",
				  "category": "OFFICE",
				  "priceCents": 2590,
				  "minimumStock": 3
				}
				""".formatted(sku, name);
	}

	private MockMvcRequestBuilder postProduct(String body) {
		return this.mvc.post().uri("/products").contentType(MediaType.APPLICATION_JSON).content(body);
	}

	// P-01 to P-21, all in one statement: generate_series gives the numbers.
	private void insertMany(int count) {
		this.jdbc.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock)
				SELECT 'P-' || lpad(n::text, 2, '0'), 'Produto ' || n, '', 'OFFICE', n * 100, 0
				FROM generate_series(1, :count) AS n
				""").param("count", count).update();
	}

}
