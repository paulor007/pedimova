package br.com.pedimova.inventory.api.controller;

import java.util.UUID;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.SecurityTestConfiguration;
import br.com.pedimova.inventory.Stock;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The balances of the stock over HTTP (RF08), with the products of the specification.
 * Each test runs in a transaction undone at its end.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class BalanceTests {

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	private UUID thermos;

	private UUID knives;

	private UUID blender;

	@BeforeEach
	void theStockOfTheSpecification() {
		Stock stock = new Stock(this.jdbc);
		this.thermos = stock.product("COZ-001", "Garrafa térmica 1 L", 10, 42, 2);
		this.knives = stock.product("COZ-002", "Jogo de facas inox, 6 peças", 8, 8, 2);
		this.blender = stock.product("ELE-002", "Liquidificador 900 W", 4);
	}

	@Test
	void listsEveryProductBySku() {
		MvcTestResult list = this.mvc.get().uri("/stock/balances").exchange();

		assertThat(list).hasStatusOk()
			.bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("COZ-001", "COZ-002", "ELE-002");
		assertThat(list).bodyJson()
			.extractingPath("$.items[0]")
			.asMap()
			.containsEntry("productId", this.thermos.toString())
			.containsEntry("name", "Garrafa térmica 1 L")
			.containsEntry("active", true)
			.containsEntry("physical", 42)
			.containsEntry("reserved", 2)
			.containsEntry("available", 40)
			.containsEntry("minimum", 10)
			.containsEntry("alert", "NORMAL");
		assertThat(list).bodyJson().extractingPath("$.total").isEqualTo(3);
	}

	@ParameterizedTest
	@CsvSource({ "COZ-001,NORMAL", "COZ-002,BELOW_MINIMUM", "ELE-002,OUT_OF_STOCK" })
	void comparesWhatIsAvailableWithTheMinimum(String sku, String alert) {
		assertThat(this.mvc.get().uri("/stock/balances?search={sku}", sku)).bodyJson()
			.extractingPath("$.items[*].alert")
			.asArray()
			.containsExactly(alert);
	}

	@Test
	void findsWhatNeedsStock() {
		new Stock(this.jdbc).product("LIM-009", "Sem mínimo e sem estoque", 0);

		assertThat(this.mvc.get().uri("/stock/balances?belowMinimum=true")).bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("COZ-002", "ELE-002", "LIM-009");
	}

	@Test
	void asksForNoMoreOfAnInactiveProduct() {
		this.jdbc.sql("UPDATE stock_item SET active = false WHERE product_id = ?").param(this.blender).update();

		assertThat(this.mvc.get().uri("/stock/balances?belowMinimum=true")).bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("COZ-002");
		// It is still in the list, with what there is of it.
		assertThat(this.mvc.get().uri("/stock/balances")).bodyJson().extractingPath("$.total").isEqualTo(3);
	}

	@ParameterizedTest
	@ValueSource(strings = { "termica", "TÉRMICA", "coz-001", " garrafa " })
	void searchesTheNameAndTheSkuWithoutAccentsOrCapitals(String search) {
		assertThat(this.mvc.get().uri("/stock/balances?search={search}", search)).bodyJson()
			.extractingPath("$.items[*].productId")
			.asArray()
			.containsExactly(this.thermos.toString());
	}

	@Test
	void sortsByWhatIsAvailable() {
		assertThat(this.mvc.get().uri("/stock/balances?sortColumn=AVAILABLE")).bodyJson()
			.extractingPath("$.items[*].available")
			.asArray()
			.containsExactly(0, 6, 40);
		assertThat(this.mvc.get().uri("/stock/balances?sortColumn=AVAILABLE&direction=DESC")).bodyJson()
			.extractingPath("$.items[*].available")
			.asArray()
			.containsExactly(40, 6, 0);
	}

	@Test
	void answersTheBalancesOfSomeProducts() {
		assertThat(this.mvc.get()
			.uri("/stock/balances?productId={a}&productId={b}&productId={c}", this.blender, this.knives,
					UUID.randomUUID()))
			.bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("COZ-002", "ELE-002");
	}

	@Test
	void takesOnePageOfProductsAtATime() {
		String ids = "productId=" + this.thermos + "&";

		assertThat(this.mvc.get().uri("/stock/balances?" + ids.repeat(20))).hasStatusOk();
		assertThat(this.mvc.get().uri("/stock/balances?" + ids.repeat(21))).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void comesInPagesOfTwenty() {
		Stock stock = new Stock(this.jdbc);
		for (int number = 10; number < 30; number++) {
			stock.product("ESC-0" + number, "Caderno " + number, 0);
		}

		MvcTestResult last = this.mvc.get().uri("/stock/balances?page=99").exchange();

		assertThat(last).bodyJson().extractingPath("$.page").isEqualTo(2);
		assertThat(last).bodyJson().extractingPath("$.pageCount").isEqualTo(2);
		assertThat(last).bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("ESC-027", "ESC-028", "ESC-029");
	}

	@Test
	void answersTheBalanceOfOneProduct() {
		assertThat(this.mvc.get().uri("/stock/balances/{id}", this.knives)).hasStatusOk()
			.bodyJson()
			.extractingPath("$.available")
			.isEqualTo(6);
		assertThat(this.mvc.get().uri("/stock/balances/{id}", UUID.randomUUID())).hasStatus(HttpStatus.NOT_FOUND)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

	@Test
	void leavesOutADeletedProduct() {
		this.jdbc.sql("UPDATE stock_item SET deleted_at = now() WHERE product_id = ?").param(this.blender).update();

		assertThat(this.mvc.get().uri("/stock/balances")).bodyJson()
			.extractingPath("$.items[*].sku")
			.asArray()
			.containsExactly("COZ-001", "COZ-002");
		assertThat(this.mvc.get().uri("/stock/balances/{id}", this.blender)).hasStatus(HttpStatus.NOT_FOUND);
	}

	@ParameterizedTest
	@ValueSource(strings = { "sortColumn=COLOR", "productId=abc", "page=two", "belowMinimum=maybe" })
	void refusesAParameterOutOfItsRules(String parameter) {
		assertThat(this.mvc.get().uri("/stock/balances?" + parameter)).hasStatus(HttpStatus.BAD_REQUEST)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON);
	}

}
