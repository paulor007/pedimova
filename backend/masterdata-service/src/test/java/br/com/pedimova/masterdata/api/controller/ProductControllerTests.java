package br.com.pedimova.masterdata.api.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.SecurityTestConfiguration;
import br.com.pedimova.masterdata.domain.model.ProductCategory;
import br.com.pedimova.masterdata.domain.repository.ProductRepository;
import jakarta.persistence.EntityManager;
import org.assertj.core.api.InstanceOfAssertFactories;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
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
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
@Transactional
class ProductControllerTests {

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private ProductRepository repository;

	@Autowired
	private EntityManager entityManager;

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

		assertThat(created).hasStatus(HttpStatus.CREATED)
			.hasHeader(HttpHeaders.ETAG, "\"0\"")
			.bodyJson()
			.isLenientlyEqualTo("""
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
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.isLenientlyEqualTo("""
					{
					  "title": "Bad Request",
					  "status": 400,
					  "detail": "Failed to read request",
					  "errors": [
					    {
					      "pointer": "#/category",
					      "code": "Enum",
					      "detail": "Use one of: KITCHEN, OFFICE, CLEANING, APPLIANCES"
					    }
					  ]
					}
					""");
	}

	// A price in reais where cents are expected: refused, not cut to 25 cents.
	@Test
	void refusesAFractionOfACent() {
		String body = product("ESC-010", "Grampeador").replace("2590", "25.90");

		assertThat(postProduct(body)).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "errors": [ { "pointer": "#/priceCents", "code": "Type", "detail": "Use a whole number" } ] }
					""");
	}

	// Text where a number goes points at the field too, without repeating it.
	@Test
	void pointsAtTextWhereANumberGoes() {
		String body = product("ESC-010", "Grampeador").replace("\"minimumStock\": 3", "\"minimumStock\": \"cinco\"");

		MvcTestResult refused = postProduct(body).exchange();

		assertThat(refused).hasStatus(HttpStatus.BAD_REQUEST).bodyJson().isLenientlyEqualTo("""
				{ "errors": [ { "pointer": "#/minimumStock", "code": "Type", "detail": "Use a whole number" } ] }
				""");
		assertThat(refused).bodyText().doesNotContain("cinco");
	}

	// A body that is not JSON has no field to point at: 400, without the list.
	@Test
	void answersBadRequestWithoutFieldsForABodyThatIsNotJson() {
		assertThat(postProduct("{ \"sku\": ")).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.doesNotHavePath("$.errors");
	}

	// The ETag is the version. A read that already has it gets 304, without
	// the body; a weak tag is enough for that, as RFC 9110 allows.
	@Test
	void answersNotModifiedForTheVersionAlreadyRead() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(this.mvc.get().uri("/products/{id}", id)).hasStatusOk().hasHeader(HttpHeaders.ETAG, "\"0\"");
		assertThat(this.mvc.get().uri("/products/{id}", id).header(HttpHeaders.IF_NONE_MATCH, "\"0\""))
			.hasStatus(HttpStatus.NOT_MODIFIED)
			.bodyText()
			.isEmpty();
		assertThat(this.mvc.get().uri("/products/{id}", id).header(HttpHeaders.IF_NONE_MATCH, "W/\"0\""))
			.hasStatus(HttpStatus.NOT_MODIFIED);
		assertThat(this.mvc.get().uri("/products/{id}", id).header(HttpHeaders.IF_NONE_MATCH, "\"1\"")).hasStatusOk();
	}

	@Test
	void updatesOverTheVersionRead() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(putProduct(id, "\"0\"", product("ESC-011", " Grampeador de mesa "))).hasStatusOk()
			.hasHeader(HttpHeaders.ETAG, "\"1\"")
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "id": "%s", "sku": "ESC-011", "name": "Grampeador de mesa",
					  "description": "Para até 20 folhas", "minimumStock": 3, "active": true, "version": 1 }
					""".formatted(id));
		assertThat(row(id)).containsEntry("sku", "ESC-011")
			.containsEntry("name", "Grampeador de mesa")
			.containsEntry("version", 1L);
	}

	// Someone saved the product after this client read it. The change over the
	// old version is refused, and the other one stays.
	@Test
	void refusesToUpdateAnOldVersion() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);
		assertThat(putProduct(id, "\"0\"", product("ESC-010", "Grampeador de mesa"))).hasStatusOk();

		assertThat(putProduct(id, "\"0\"", product("ESC-010", "Grampeador de bolso")))
			.hasStatus(HttpStatus.PRECONDITION_FAILED)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(row(id)).containsEntry("name", "Grampeador de mesa").containsEntry("version", 1L);
	}

	// Without If-Match, or with *, the change would go over whatever version
	// is there, and could erase another one unseen.
	@ParameterizedTest
	@NullSource
	@ValueSource(strings = "*")
	void requiresTheVersionRead(String ifMatch) {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(putProduct(id, ifMatch, product("ESC-010", "Grampeador de mesa")))
			.hasStatus(HttpStatus.PRECONDITION_REQUIRED)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(row(id)).containsEntry("name", "Grampeador").containsEntry("version", 0L);
	}

	// A weak tag may stand for a different body that means the same, so
	// If-Match never takes it; the others are not tags this service gives out.
	@ParameterizedTest
	@ValueSource(strings = { "W/\"0\"", "\"abc\"", "0" })
	void refusesATagThatIsNotAVersion(String ifMatch) {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(putProduct(id, ifMatch, product("ESC-010", "Grampeador de mesa")))
			.hasStatus(HttpStatus.PRECONDITION_FAILED)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(row(id)).containsEntry("name", "Grampeador").containsEntry("version", 0L);
	}

	// RFC 9110 lets If-Match hold a list of tags; the contract of Pedimova takes
	// exactly one, the version read. A list is refused, in one line or in two,
	// even with the current version in it.
	@Test
	void takesASingleVersion() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(putProduct(id, "\"0\", \"1\"", product("ESC-010", "Grampeador de mesa")))
			.hasStatus(HttpStatus.PRECONDITION_FAILED)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(
				putProduct(id, "\"0\"", product("ESC-010", "Grampeador de mesa")).header(HttpHeaders.IF_MATCH, "\"1\""))
			.hasStatus(HttpStatus.PRECONDITION_FAILED);
		assertThat(row(id)).containsEntry("name", "Grampeador").containsEntry("version", 0L);
	}

	@Test
	void refusesTheSkuOfAnotherProduct() {
		insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);
		UUID id = insert("ESC-020", "Furador", ProductCategory.OFFICE, 1890, true);

		assertThat(putProduct(id, "\"0\"", product("ESC-010", "Furador"))).hasStatus(HttpStatus.CONFLICT)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "errors": [ { "pointer": "#/sku", "code": "Unique" } ] }
					""");
	}

	// Another request saved the product between the read and the write of this
	// one, both over version 0. The product this request read stays in memory,
	// as in a request an instant behind, and @Version refuses its write.
	@Test
	void answersConflictForAChangeMadeAtTheSameTime() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);
		this.repository.findById(id).orElseThrow();
		this.jdbc.sql("UPDATE product SET name = 'Grampeador de mesa', version = 1 WHERE id = :id")
			.param("id", id)
			.update();

		assertThat(putProduct(id, "\"0\"", product("ESC-010", "Grampeador de bolso"))).hasStatus(HttpStatus.CONFLICT)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(row(id)).containsEntry("name", "Grampeador de mesa").containsEntry("version", 1L);
	}

	// The same data again changes nothing, not even the version; the spaces
	// around the name do not count, since they are never stored.
	@Test
	void keepsTheVersionWhenNothingChanges() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);
		assertThat(putProduct(id, "\"0\"", product("ESC-010", "Grampeador"))).hasHeader(HttpHeaders.ETAG, "\"1\"");

		assertThat(putProduct(id, "\"1\"", product("ESC-010", " Grampeador "))).hasStatusOk()
			.hasHeader(HttpHeaders.ETAG, "\"1\"");
		assertThat(row(id)).containsEntry("version", 1L);
	}

	@Test
	void answersNotFoundForAChangeToAnUnknownProduct() {
		assertThat(putProduct(UUID.randomUUID(), "\"0\"", product("ESC-010", "Grampeador")))
			.hasStatus(HttpStatus.NOT_FOUND)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	// A change follows the same rules as a creation, field by field.
	@Test
	void checksTheFieldsOfAChange() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(putProduct(id, "\"0\"", "{}")).hasStatus(HttpStatus.BAD_REQUEST)
			.bodyJson()
			.extractingPath("$.errors[*].pointer")
			.asArray()
			.containsExactly("#/category", "#/description", "#/minimumStock", "#/name", "#/priceCents", "#/sku");
		assertThat(row(id)).containsEntry("name", "Grampeador").containsEntry("version", 0L);
	}

	// The product stays, inactive: the list and the edit screen still show it.
	// The second request finds it inactive and changes nothing.
	@Test
	void deactivatesAProductWithoutDeletingIt() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(this.mvc.delete().uri("/products/{id}/active", id)).hasStatus(HttpStatus.NO_CONTENT)
			.bodyText()
			.isEmpty();
		assertThat(this.mvc.delete().uri("/products/{id}/active", id)).hasStatus(HttpStatus.NO_CONTENT);
		assertThat(row(id)).containsEntry("active", false).containsEntry("version", 1L);
		assertThat(this.mvc.get().uri("/products/{id}", id)).hasStatusOk()
			.hasHeader(HttpHeaders.ETAG, "\"1\"")
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "sku": "ESC-010", "name": "Grampeador", "active": false, "version": 1 }
					""");
		assertThat(this.mvc.get().uri("/products?active=false")).bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("ESC-010");
	}

	@Test
	void activatesAProductAgain() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, false);

		assertThat(this.mvc.put().uri("/products/{id}/active", id)).hasStatus(HttpStatus.NO_CONTENT)
			.bodyText()
			.isEmpty();
		assertThat(this.mvc.put().uri("/products/{id}/active", id)).hasStatus(HttpStatus.NO_CONTENT);
		assertThat(row(id)).containsEntry("active", true).containsEntry("version", 1L);
	}

	@ParameterizedTest
	@ValueSource(strings = { "PUT", "DELETE" })
	void answersNotFoundForTheSituationOfAnUnknownProduct(String method) {
		assertThat(this.mvc.method(HttpMethod.valueOf(method)).uri("/products/{id}/active", UUID.randomUUID()))
			.hasStatus(HttpStatus.NOT_FOUND)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	// RN17: what was never used goes away for good, and the history keeps who
	// deleted it.
	@ParameterizedTest
	@ValueSource(booleans = { true, false })
	void deletesAProductNeverUsed(boolean active) {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, active);

		assertThat(deleteProduct(id, "\"0\"", "ESC-010")).hasStatus(HttpStatus.NO_CONTENT).bodyText().isEmpty();

		assertThat(this.mvc.get().uri("/products/{id}", id)).hasStatus(HttpStatus.NOT_FOUND);
		assertThat(deletionRecordsOf(id)).singleElement(InstanceOfAssertFactories.map(String.class, Object.class))
			.containsEntry("kind", "PRODUCT")
			.containsEntry("sku", "ESC-010")
			.containsEntry("account_name", "test-user")
			.doesNotContainEntry("account_id", null);
	}

	// The type tells this 409 apart from the one of two simultaneous changes,
	// which reading again solves.
	@Test
	void keepsAProductInUse() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);
		use(id);

		assertThat(deleteProduct(id, "\"1\"", "ESC-010")).hasStatus(HttpStatus.CONFLICT)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:record-in-use");
		assertThat(row(id)).containsEntry("version", 1L);
		assertThat(deletionRecordsOf(id)).isEmpty();
	}

	@Test
	void showsWhetherAProductIsInUse() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(this.mvc.get().uri("/products/{id}", id)).bodyJson().extractingPath("$.inUse").isEqualTo(false);
		use(id);
		this.entityManager.clear();
		assertThat(this.mvc.get().uri("/products/{id}", id)).hasHeader(HttpHeaders.ETAG, "\"1\"")
			.bodyJson()
			.extractingPath("$.inUse")
			.isEqualTo(true);
	}

	// Another version, a weak tag and a list of tags.
	@ParameterizedTest
	@ValueSource(strings = { "\"7\"", "W/\"0\"", "\"0\", \"1\"" })
	void refusesADeletionOverAnotherVersion(String ifMatch) {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(deleteProduct(id, ifMatch, "ESC-010")).hasStatus(HttpStatus.PRECONDITION_FAILED);
		assertThat(row(id)).containsEntry("version", 0L);
		assertThat(deletionRecordsOf(id)).isEmpty();
	}

	@ParameterizedTest
	@NullSource
	@ValueSource(strings = { "", "*" })
	void refusesADeletionWithoutTheVersionRead(String ifMatch) {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(deleteProduct(id, ifMatch, "ESC-010")).hasStatus(HttpStatus.PRECONDITION_REQUIRED);
		assertThat(row(id)).containsEntry("version", 0L);
	}

	// The screen turns what was typed into the SKU; the API compares, and says
	// nothing about the right one.
	@ParameterizedTest
	@ValueSource(strings = { "ESC-011", "esc-010", "ESC-010 X", "Grampeador", "" })
	void refusesADeletionConfirmedWithSomethingElse(String confirmation) {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(deleteProduct(id, "\"0\"", confirmation)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
			.bodyText()
			.doesNotContain("ESC-010");
		assertThat(row(id)).containsEntry("version", 0L);
		assertThat(deletionRecordsOf(id)).isEmpty();
	}

	@Test
	void refusesADeletionWithoutConfirmation() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);

		assertThat(deleteProduct(id, "\"0\"", null)).hasStatus(HttpStatus.BAD_REQUEST);
		assertThat(row(id)).containsEntry("version", 0L);
	}

	@Test
	void answersNotFoundForTheDeletionOfAnUnknownProduct() {
		assertThat(deleteProduct(UUID.randomUUID(), "\"0\"", "ESC-010")).hasStatus(HttpStatus.NOT_FOUND)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	// The mistake can be typed again, now right: the SKU is free, the id is new.
	@Test
	void takesTheSkuOfADeletedProductAgain() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, true);
		assertThat(deleteProduct(id, "\"0\"", "ESC-010")).hasStatus(HttpStatus.NO_CONTENT);

		assertThat(postProduct(product("ESC-010", "Grampeador de mesa"))).hasStatus(HttpStatus.CREATED)
			.bodyJson()
			.extractingPath("$.id")
			.isNotEqualTo(id.toString());
	}

	// Only the two routes above change the situation: the body of a change has
	// no field for it, and an inactive product stays inactive.
	@Test
	void keepsTheSituationWhenTheDataChanges() {
		UUID id = insert("ESC-010", "Grampeador", ProductCategory.OFFICE, 2590, false);

		assertThat(putProduct(id, "\"0\"", product("ESC-010", "Grampeador de mesa"))).hasStatusOk()
			.bodyJson()
			.extractingPath("$.active")
			.isEqualTo(false);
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

	// A change over the version in ifMatch; null sends no If-Match at all.
	private MockMvcRequestBuilder putProduct(UUID id, String ifMatch, String body) {
		MockMvcRequestBuilder request = this.mvc.put()
			.uri("/products/{id}", id)
			.contentType(MediaType.APPLICATION_JSON)
			.content(body);
		return (ifMatch != null) ? request.header(HttpHeaders.IF_MATCH, ifMatch) : request;
	}

	// A deletion over the version in ifMatch, confirmed with a text; null
	// leaves the header out.
	private MockMvcRequestBuilder deleteProduct(UUID id, String ifMatch, String confirmation) {
		MockMvcRequestBuilder request = this.mvc.delete().uri("/products/{id}", id);
		if (ifMatch != null) {
			request = request.header(HttpHeaders.IF_MATCH, ifMatch);
		}
		return (confirmation != null) ? request.header("Deletion-Confirmation", confirmation) : request;
	}

	// As registerUse() leaves the row, but inside the transaction of the test.
	private void use(UUID id) {
		this.jdbc.sql("UPDATE product SET in_use_since = now(), version = version + 1 WHERE id = :id")
			.param("id", id)
			.update();
	}

	private List<Map<String, Object>> deletionRecordsOf(UUID id) {
		return this.jdbc.sql("SELECT * FROM deletion_record WHERE record_id = :id")
			.param("id", id)
			.query()
			.listOfRows();
	}

	// What the table holds, read with SQL: a refused change leaves it as it was.
	private Map<String, Object> row(UUID id) {
		return this.jdbc.sql("SELECT sku, name, active, version FROM product WHERE id = :id")
			.param("id", id)
			.query()
			.singleRow();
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
