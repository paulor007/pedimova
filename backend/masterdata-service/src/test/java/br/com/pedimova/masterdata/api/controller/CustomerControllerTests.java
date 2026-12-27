package br.com.pedimova.masterdata.api.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.SecurityTestConfiguration;
import br.com.pedimova.masterdata.domain.repository.CustomerRepository;
import jakarta.persistence.EntityManager;
import org.assertj.core.api.InstanceOfAssertFactories;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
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
 * The customer routes as a client sees them, in the same way as
 * ProductControllerTests: the rows are written with plain SQL inside the
 * transaction of each test, which the request joins, so every test starts
 * from an empty table.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
@Transactional
@ExtendWith(OutputCaptureExtension.class)
class CustomerControllerTests {

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private CustomerRepository repository;

	@Autowired
	private EntityManager entityManager;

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

	// The spaces around the texts and a complement with nothing written are
	// left out, as the entity stores them.
	@Test
	void createsACustomerAndAnswersWhereItIs() {
		String body = customer("PERSON", " Maria da Silva ", "52998224725").replace("Apto 301", " ");

		MvcTestResult created = postCustomer(body).exchange();

		assertThat(created).hasStatus(HttpStatus.CREATED)
			.hasHeader(HttpHeaders.ETAG, "\"0\"")
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "kind": "PERSON", "name": "Maria da Silva", "document": "52998224725",
					  "address": { "postalCode": "30130010", "complement": null, "state": "MG" },
					  "active": true, "version": 0 }
					""");
		String location = created.getResponse().getHeader(HttpHeaders.LOCATION);
		assertThat(location).matches("http://localhost/customers/[0-9a-f-]{36}");
		assertThat(this.mvc.get().uri(location)).hasStatusOk()
			.bodyJson()
			.extractingPath("$.document")
			.isEqualTo("52998224725");
	}

	@ParameterizedTest
	@ValueSource(strings = { "11222333000181", "12ABC34501DE35" })
	void createsACompanyWithANumericOrAlphanumericCnpj(String cnpj) {
		assertThat(postCustomer(customer("COMPANY", "Comercial Horizonte Ltda", cnpj))).hasStatus(HttpStatus.CREATED)
			.bodyJson()
			.extractingPath("$.document")
			.isEqualTo(cnpj);
	}

	// RN17: a document once. The message does not repeat it: it is personal
	// data, and the client knows which one it sent. The table is not read
	// afterwards: the refused INSERT ends the transaction of the test, which
	// the request joined. CustomerConcurrencyTests reads it, with requests
	// that commit.
	@Test
	void refusesARepeatedDocument() {
		insert("PERSON", "Maria da Silva", "52998224725", false);

		MvcTestResult refused = postCustomer(customer("PERSON", "Maria Souza", "52998224725")).exchange();

		assertThat(refused).hasStatus(HttpStatus.CONFLICT)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "errors": [ { "pointer": "#/document", "code": "Unique" } ] }
					""");
		assertThat(refused).bodyText().doesNotContain("52998224725");
	}

	// The log names the constraint that refused the write, but not the values
	// of the row: PostgreSQL puts the document in the detail of its error,
	// which the driver leaves out (logServerErrorDetail=false).
	@Test
	void leavesARepeatedDocumentOutOfTheLog(CapturedOutput output) {
		insert("PERSON", "Maria da Silva", "52998224725", false);

		assertThat(postCustomer(customer("PERSON", "Maria Souza", "52998224725"))).hasStatus(HttpStatus.CONFLICT);
		assertThat(output).contains("customer_document_unique").doesNotContain("52998224725");
	}

	// A kind or a state outside the list is not readable as JSON, and still
	// points at its field, with the accepted values and without the one sent.
	@Test
	void pointsAtAKindOutsideTheList() {
		MvcTestResult refused = postCustomer(customer("ROBOT", "Maria da Silva", "52998224725")).exchange();

		assertThat(refused).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "errors": [ { "pointer": "#/kind", "code": "Enum", "detail": "Use one of: PERSON, COMPANY" } ] }
					""");
		assertThat(refused).bodyText().doesNotContain("ROBOT").doesNotContain("52998224725");
	}

	@Test
	void pointsAtAStateOutsideTheList() {
		String body = customer("PERSON", "Maria da Silva", "52998224725").replace("\"MG\"", "\"XX\"");

		MvcTestResult refused = postCustomer(body).exchange();

		assertThat(refused).hasStatus(HttpStatus.BAD_REQUEST).bodyJson().isLenientlyEqualTo("""
				{ "errors": [ { "pointer": "#/address/state", "code": "Enum" } ] }
				""");
		assertThat(refused).bodyJson().extractingPath("$.errors.length()").isEqualTo(1);
		assertThat(refused).bodyJson()
			.extractingPath("$.errors[0].detail")
			.asString()
			.startsWith("Use one of: AC, AL, AM")
			.endsWith("SE, SP, TO");
		assertThat(refused).bodyText().doesNotContain("XX").doesNotContain("52998224725");
	}

	@Test
	void listsEveryFieldLeftOut() {
		assertThat(postCustomer("{}")).hasStatus(HttpStatus.BAD_REQUEST)
			.bodyJson()
			.extractingPath("$.errors[*].pointer")
			.asArray()
			.containsExactly("#/address", "#/document", "#/email", "#/kind", "#/name", "#/phone");
	}

	// The fields of the address get a pointer of their own (RFC 6901).
	@Test
	void listsEveryFieldOfTheAddressLeftOut() {
		String body = customer("PERSON", "Maria da Silva", "52998224725").replaceAll("(?s)\"address\": \\{.*?\\}",
				"\"address\": {}");

		assertThat(postCustomer(body)).hasStatus(HttpStatus.BAD_REQUEST)
			.bodyJson()
			.extractingPath("$.errors[*].pointer")
			.asArray()
			.containsExactly("#/address/city", "#/address/district", "#/address/number", "#/address/postalCode",
					"#/address/state", "#/address/street");
	}

	@Test
	void checksTheFormatOfEachField() {
		String body = customer("PERSON", "a".repeat(151), "52998224724").replace("maria@example.com", "maria")
			.replace("31998765432", "(31) 99876-5432")
			.replace("30130010", "30130-010")
			.replace("Apto 301", "a".repeat(61));

		assertThat(postCustomer(body)).hasStatus(HttpStatus.BAD_REQUEST).bodyJson().isLenientlyEqualTo("""
				{ "errors": [
				  { "pointer": "#/address/complement", "code": "Size" },
				  { "pointer": "#/address/postalCode", "code": "Pattern" },
				  { "pointer": "#/document", "code": "ValidDocument" },
				  { "pointer": "#/email", "code": "Email" },
				  { "pointer": "#/name", "code": "Size" },
				  { "pointer": "#/phone", "code": "Pattern" } ] }
				""");
		assertThat(count()).isZero();
	}

	// A wrong check digit, the document of the other kind, punctuation and the
	// letters of a CNPJ in lowercase: the document goes as it is stored.
	@ParameterizedTest
	@CsvSource({ "PERSON, 52998224724", "PERSON, 11111111111", "PERSON, 11222333000181", "PERSON, 529.982.247-25",
			"COMPANY, 11222333000182", "COMPANY, 52998224725", "COMPANY, 11.222.333/0001-81",
			"COMPANY, 12abc34501de35" })
	void refusesADocumentThatIsNotOfTheKind(String kind, String document) {
		assertThat(postCustomer(customer(kind, "Maria da Silva", document))).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "errors": [ { "pointer": "#/document", "code": "ValidDocument" } ] }
					""");
	}

	// Formats that Bean Validation alone would take, but the table would not:
	// the API refuses them first, field by field. A quoted local part may
	// have a space or an @, and \u00a0 is a space that does not break.
	@ParameterizedTest
	@ValueSource(strings = { "\\\"maria silva\\\"@example.com", "\\\"maria@silva\\\"@example.com",
			"maria\u00a0silva@example.com" })
	void refusesAnEmailTheTableWouldRefuse(String email) {
		String body = customer("PERSON", "Maria da Silva", "52998224725").replace("maria@example.com", email);

		assertThat(postCustomer(body)).hasStatus(HttpStatus.BAD_REQUEST).bodyJson().isLenientlyEqualTo("""
				{ "errors": [ { "pointer": "#/email", "code": "Email" } ] }
				""");
	}

	@ParameterizedTest
	@ValueSource(strings = { "\"kind\": \"PERSON\"", "\"state\": \"MG\"" })
	void refusesAValueOutsideTheList(String field) {
		String body = customer("PERSON", "Maria da Silva", "52998224725").replace(field,
				field.replaceAll("\"[A-Z]+\"$", "\"XX\""));

		assertThat(postCustomer(body)).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(count()).isZero();
	}

	@Test
	void updatesOverTheVersionRead() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);
		String body = customer("PERSON", " Maria da Silva Souza ", "11144477735").replace("Belo Horizonte", "Contagem");

		assertThat(putCustomer(id, "\"0\"", body)).hasStatusOk()
			.hasHeader(HttpHeaders.ETAG, "\"1\"")
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "id": "%s", "name": "Maria da Silva Souza", "document": "11144477735",
					  "email": "maria@example.com", "address": { "city": "Contagem", "complement": "Apto 301" },
					  "active": true, "version": 1 }
					""".formatted(id));
		assertThat(row(id)).containsEntry("name", "Maria da Silva Souza")
			.containsEntry("document", "11144477735")
			.containsEntry("city", "Contagem")
			.containsEntry("version", 1L);
	}

	// The document of a customer is its own: keeping it is no repetition.
	@Test
	void keepsTheDocumentOfTheSameCustomer() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(putCustomer(id, "\"0\"", customer("PERSON", "Maria Souza", "52998224725"))).hasStatusOk();
	}

	@Test
	void refusesTheDocumentOfAnotherCustomer() {
		insert("PERSON", "Maria da Silva", "52998224725", true);
		UUID id = insert("PERSON", "Carla Mendes", "11144477735", true);

		assertThat(putCustomer(id, "\"0\"", customer("PERSON", "Carla Mendes", "52998224725")))
			.hasStatus(HttpStatus.CONFLICT)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "errors": [ { "pointer": "#/document", "code": "Unique" } ] }
					""");
	}

	// A change of kind takes a document of the new kind.
	@Test
	void checksTheDocumentAgainstTheNewKind() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(putCustomer(id, "\"0\"", customer("COMPANY", "Maria da Silva", "52998224725")))
			.hasStatus(HttpStatus.BAD_REQUEST)
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "errors": [ { "pointer": "#/document", "code": "ValidDocument" } ] }
					""");
		assertThat(row(id)).containsEntry("kind", "PERSON").containsEntry("version", 0L);
	}

	@Test
	void refusesToUpdateAnOldVersion() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);
		assertThat(putCustomer(id, "\"0\"", customer("PERSON", "Maria Souza", "52998224725"))).hasStatusOk();

		assertThat(putCustomer(id, "\"0\"", customer("PERSON", "Maria Lima", "52998224725")))
			.hasStatus(HttpStatus.PRECONDITION_FAILED)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(row(id)).containsEntry("name", "Maria Souza").containsEntry("version", 1L);
	}

	@ParameterizedTest
	@NullSource
	@ValueSource(strings = "*")
	void requiresTheVersionRead(String ifMatch) {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(putCustomer(id, ifMatch, customer("PERSON", "Maria Souza", "52998224725")))
			.hasStatus(HttpStatus.PRECONDITION_REQUIRED)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(row(id)).containsEntry("name", "Maria da Silva").containsEntry("version", 0L);
	}

	// A weak tag, what is not a tag of this service and a list of tags, even
	// with the current version in it: If-Match takes exactly the version read.
	@ParameterizedTest
	@ValueSource(strings = { "W/\"0\"", "\"abc\"", "0", "\"0\", \"1\"" })
	void refusesATagThatIsNotAVersion(String ifMatch) {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(putCustomer(id, ifMatch, customer("PERSON", "Maria Souza", "52998224725")))
			.hasStatus(HttpStatus.PRECONDITION_FAILED)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(row(id)).containsEntry("name", "Maria da Silva").containsEntry("version", 0L);
	}

	// Another request saved the customer between the read and the write of
	// this one, both over version 0, as in ProductControllerTests.
	// CustomerConcurrencyTests runs the same with two real transactions.
	@Test
	void answersConflictForAChangeMadeAtTheSameTime() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);
		this.repository.findById(id).orElseThrow();
		this.jdbc.sql("UPDATE customer SET name = 'Maria Souza', version = 1 WHERE id = :id").param("id", id).update();

		assertThat(putCustomer(id, "\"0\"", customer("PERSON", "Maria Lima", "52998224725")))
			.hasStatus(HttpStatus.CONFLICT)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(row(id)).containsEntry("name", "Maria Souza").containsEntry("version", 1L);
	}

	@Test
	void keepsTheVersionWhenNothingChanges() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);
		String body = customer("PERSON", "Maria da Silva", "52998224725");
		assertThat(putCustomer(id, "\"0\"", body)).hasHeader(HttpHeaders.ETAG, "\"1\"");

		assertThat(putCustomer(id, "\"1\"", body.replace("Centro", " Centro "))).hasStatusOk()
			.hasHeader(HttpHeaders.ETAG, "\"1\"");
		assertThat(row(id)).containsEntry("version", 1L);
	}

	@Test
	void answersNotFoundForAChangeToAnUnknownCustomer() {
		assertThat(putCustomer(UUID.randomUUID(), "\"0\"", customer("PERSON", "Maria da Silva", "52998224725")))
			.hasStatus(HttpStatus.NOT_FOUND)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void checksTheFieldsOfAChange() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(putCustomer(id, "\"0\"", "{}")).hasStatus(HttpStatus.BAD_REQUEST)
			.bodyJson()
			.extractingPath("$.errors[*].pointer")
			.asArray()
			.containsExactly("#/address", "#/document", "#/email", "#/kind", "#/name", "#/phone");
		assertThat(row(id)).containsEntry("name", "Maria da Silva").containsEntry("version", 0L);
	}

	// Only the routes of the situation change it: the body of a change has no
	// field for it, and an inactive customer stays inactive.
	@Test
	void keepsTheSituationWhenTheDataChanges() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", false);

		assertThat(putCustomer(id, "\"0\"", customer("PERSON", "Maria Souza", "52998224725"))).hasStatusOk()
			.bodyJson()
			.extractingPath("$.active")
			.isEqualTo(false);
	}

	// The customer stays, inactive: the list and the edit screen still show
	// it. The second request finds it inactive and changes nothing.
	@Test
	void deactivatesACustomerWithoutDeletingIt() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(this.mvc.delete().uri("/customers/{id}/active", id)).hasStatus(HttpStatus.NO_CONTENT)
			.bodyText()
			.isEmpty();
		assertThat(this.mvc.delete().uri("/customers/{id}/active", id)).hasStatus(HttpStatus.NO_CONTENT);
		assertThat(row(id)).containsEntry("active", false).containsEntry("version", 1L);
		assertThat(this.mvc.get().uri("/customers/{id}", id)).hasStatusOk()
			.hasHeader(HttpHeaders.ETAG, "\"1\"")
			.bodyJson()
			.isLenientlyEqualTo("""
					{ "document": "52998224725", "active": false, "version": 1 }
					""");
		assertThat(this.mvc.get().uri("/customers").param("active", "false")).bodyJson()
			.extractingPath("$.items[*].document")
			.asArray()
			.containsExactly("52998224725");
	}

	@Test
	void activatesACustomerAgain() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", false);

		assertThat(this.mvc.put().uri("/customers/{id}/active", id)).hasStatus(HttpStatus.NO_CONTENT)
			.bodyText()
			.isEmpty();
		assertThat(this.mvc.put().uri("/customers/{id}/active", id)).hasStatus(HttpStatus.NO_CONTENT);
		assertThat(row(id)).containsEntry("active", true).containsEntry("version", 1L);
	}

	@ParameterizedTest
	@ValueSource(strings = { "PUT", "DELETE" })
	void answersNotFoundForTheSituationOfAnUnknownCustomer(String method) {
		assertThat(this.mvc.method(HttpMethod.valueOf(method)).uri("/customers/{id}/active", UUID.randomUUID()))
			.hasStatus(HttpStatus.NOT_FOUND)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	// RN17: what was never used goes away for good, and the history keeps who
	// deleted it.
	@ParameterizedTest
	@ValueSource(booleans = { true, false })
	void deletesACustomerNeverUsed(boolean active) {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", active);

		assertThat(deleteCustomer(id, "\"0\"", "52998224725")).hasStatus(HttpStatus.NO_CONTENT).bodyText().isEmpty();

		assertThat(this.mvc.get().uri("/customers/{id}", id)).hasStatus(HttpStatus.NOT_FOUND);
		assertThat(deletionRecordsOf(id)).singleElement(InstanceOfAssertFactories.map(String.class, Object.class))
			.containsEntry("kind", "CUSTOMER")
			.containsEntry("sku", null)
			.containsEntry("account_name", "test-user")
			.doesNotContainEntry("account_id", null);
	}

	// The type tells this 409 apart from the one of two simultaneous changes,
	// which reading again solves.
	@Test
	void keepsACustomerInUse() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);
		use(id);

		assertThat(deleteCustomer(id, "\"1\"", "52998224725")).hasStatus(HttpStatus.CONFLICT)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:record-in-use");
		assertThat(row(id)).containsEntry("version", 1L);
		assertThat(deletionRecordsOf(id)).isEmpty();
	}

	@Test
	void showsWhetherACustomerIsInUse() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(this.mvc.get().uri("/customers/{id}", id)).bodyJson().extractingPath("$.inUse").isEqualTo(false);
		use(id);
		this.entityManager.clear();
		assertThat(this.mvc.get().uri("/customers/{id}", id)).hasHeader(HttpHeaders.ETAG, "\"1\"")
			.bodyJson()
			.extractingPath("$.inUse")
			.isEqualTo(true);
	}

	// Another version, a weak tag and a list of tags.
	@ParameterizedTest
	@ValueSource(strings = { "\"7\"", "W/\"0\"", "\"0\", \"1\"" })
	void refusesADeletionOverAnotherVersion(String ifMatch) {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(deleteCustomer(id, ifMatch, "52998224725")).hasStatus(HttpStatus.PRECONDITION_FAILED);
		assertThat(row(id)).containsEntry("version", 0L);
		assertThat(deletionRecordsOf(id)).isEmpty();
	}

	@ParameterizedTest
	@NullSource
	@ValueSource(strings = { "", "*" })
	void refusesADeletionWithoutTheVersionRead(String ifMatch) {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(deleteCustomer(id, ifMatch, "52998224725")).hasStatus(HttpStatus.PRECONDITION_REQUIRED);
		assertThat(row(id)).containsEntry("version", 0L);
	}

	// The API compares with the document as it is stored, without punctuation,
	// and never repeats it: it is personal data.
	@ParameterizedTest
	@ValueSource(strings = { "11144477735", "529.982.247-25", "Maria da Silva", "" })
	void refusesADeletionConfirmedWithSomethingElse(String confirmation) {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(deleteCustomer(id, "\"0\"", confirmation)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
			.bodyText()
			.doesNotContain("52998224725");
		assertThat(row(id)).containsEntry("version", 0L);
		assertThat(deletionRecordsOf(id)).isEmpty();
	}

	@Test
	void refusesADeletionWithoutConfirmation() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);

		assertThat(deleteCustomer(id, "\"0\"", null)).hasStatus(HttpStatus.BAD_REQUEST);
		assertThat(row(id)).containsEntry("version", 0L);
	}

	@Test
	void answersNotFoundForTheDeletionOfAnUnknownCustomer() {
		assertThat(deleteCustomer(UUID.randomUUID(), "\"0\"", "52998224725")).hasStatus(HttpStatus.NOT_FOUND)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	// The history of deletions keeps the id, and nothing about the person.
	@Test
	void forgetsThePersonalDataOfADeletedCustomer() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);
		assertThat(deleteCustomer(id, "\"0\"", "52998224725")).hasStatus(HttpStatus.NO_CONTENT);

		assertThat(deletionRecordsOf(id).toString()).contains(id.toString())
			.doesNotContain("52998224725", "Maria", "contato@example.com", "31998765432");
	}

	@Test
	void takesTheDocumentOfADeletedCustomerAgain() {
		UUID id = insert("PERSON", "Maria da Silva", "52998224725", true);
		assertThat(deleteCustomer(id, "\"0\"", "52998224725")).hasStatus(HttpStatus.NO_CONTENT);

		assertThat(postCustomer(customer("PERSON", "Maria Souza", "52998224725"))).hasStatus(HttpStatus.CREATED)
			.bodyJson()
			.extractingPath("$.id")
			.isNotEqualTo(id.toString());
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

	// The body of a create or of a change; the tests vary the kind, the name
	// and the document.
	private static String customer(String kind, String name, String document) {
		return """
				{
				  "kind": "%s",
				  "name": "%s",
				  "document": "%s",
				  "email": "maria@example.com",
				  "phone": "31998765432",
				  "address": {
				    "postalCode": "30130010",
				    "street": "Avenida Afonso Pena",
				    "number": "1500",
				    "complement": "Apto 301",
				    "district": "Centro",
				    "city": "Belo Horizonte",
				    "state": "MG"
				  }
				}
				""".formatted(kind, name, document);
	}

	private MockMvcRequestBuilder postCustomer(String body) {
		return this.mvc.post().uri("/customers").contentType(MediaType.APPLICATION_JSON).content(body);
	}

	// A change over the version in ifMatch; null sends no If-Match at all.
	private MockMvcRequestBuilder putCustomer(UUID id, String ifMatch, String body) {
		MockMvcRequestBuilder request = this.mvc.put()
			.uri("/customers/{id}", id)
			.contentType(MediaType.APPLICATION_JSON)
			.content(body);
		return (ifMatch != null) ? request.header(HttpHeaders.IF_MATCH, ifMatch) : request;
	}

	// A deletion over the version in ifMatch, confirmed with a text; null
	// leaves the header out.
	private MockMvcRequestBuilder deleteCustomer(UUID id, String ifMatch, String confirmation) {
		MockMvcRequestBuilder request = this.mvc.delete().uri("/customers/{id}", id);
		if (ifMatch != null) {
			request = request.header(HttpHeaders.IF_MATCH, ifMatch);
		}
		return (confirmation != null) ? request.header("Deletion-Confirmation", confirmation) : request;
	}

	// As registerUse() leaves the row, but inside the transaction of the test.
	private void use(UUID id) {
		this.jdbc.sql("UPDATE customer SET in_use_since = now(), version = version + 1 WHERE id = :id")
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
		return this.jdbc.sql("SELECT kind, name, document, city, active, version FROM customer WHERE id = :id")
			.param("id", id)
			.query()
			.singleRow();
	}

	private long count() {
		return this.jdbc.sql("SELECT count(*) FROM customer").query(Long.class).single();
	}

}
