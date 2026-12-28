package br.com.pedimova.masterdata.api.controller;

import java.util.UUID;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.SecurityTestConfiguration;
import br.com.pedimova.masterdata.TestIdentityProvider;
import org.junit.jupiter.api.AfterEach;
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
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The route a service calls before it writes about a product (RN17). What registerUse()
 * promises has tests of its own, in RegisterUseTests. The use is committed, so nothing
 * here runs in a transaction of the test.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class UseControllerTests {

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@AfterEach
	void removeTheProduct() {
		this.transaction.executeWithoutResult((status) -> {
			this.jdbc.sql("SET LOCAL session_replication_role = replica").update();
			this.jdbc.sql("DELETE FROM product").update();
		});
	}

	@Test
	void keepsForGoodAProductThatAServiceIsAboutToUse() {
		UUID id = this.jdbc.sql("""
				INSERT INTO product (sku, name, description, category, price_cents, minimum_stock)
				VALUES ('COZ-001', 'Garrafa térmica 1 L', '', 'KITCHEN', 8990, 10) RETURNING id
				""").query(UUID.class).single();

		assertThat(registerUse(id.toString())).hasStatus(HttpStatus.NO_CONTENT);
		assertThat(registerUse(id.toString())).hasStatus(HttpStatus.NO_CONTENT);

		assertThat(this.mvc.delete()
			.uri("/products/{id}", id)
			.header(HttpHeaders.IF_MATCH, "\"1\"")
			.header("Deletion-Confirmation", "COZ-001")).hasStatus(HttpStatus.CONFLICT)
			.bodyJson()
			.extractingPath("$.type")
			.isEqualTo("urn:pedimova:problem:record-in-use");
	}

	@Test
	void saysThatThereIsNoSuchProduct() {
		assertThat(registerUse(UUID.randomUUID().toString())).hasStatus(HttpStatus.NOT_FOUND)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
		assertThat(registerUse("abc")).hasStatus(HttpStatus.BAD_REQUEST);
	}

	@Test
	void staysOutOfTheDescriptionForTheScreens() {
		assertThat(this.mvc.get().uri("/v3/api-docs")).bodyText().doesNotContain("/internal/");
	}

	private MvcTestResult registerUse(String id) {
		String token = TestIdentityProvider.sign(TestIdentityProvider.claimsFor("RECORD_USE").build());
		return this.mvc.put()
			.uri("/internal/products/{id}/use", id)
			.header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
			.exchange();
	}

}
