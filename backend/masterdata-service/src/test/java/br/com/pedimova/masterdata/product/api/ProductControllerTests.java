package br.com.pedimova.masterdata.product.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.product.domain.ProductCategory;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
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

}
