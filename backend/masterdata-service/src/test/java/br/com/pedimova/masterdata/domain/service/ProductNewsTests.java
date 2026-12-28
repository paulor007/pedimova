package br.com.pedimova.masterdata.domain.service;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.domain.exception.SkuInUseException;
import br.com.pedimova.masterdata.domain.model.Account;
import br.com.pedimova.masterdata.domain.model.Product;
import br.com.pedimova.masterdata.domain.model.ProductCategory;
import br.com.pedimova.masterdata.domain.model.ProductData;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

/*
 * Every change of a product leaves its news in the outbox, in the same transaction
 * (RNF04).
 */
@SpringBootTest
@Transactional
@Import(PostgresTestConfiguration.class)
class ProductNewsTests {

	private static final Account ACCOUNT = new Account("8f7d2a34-0000-4000-8000-000000000001", "admin");

	@Autowired
	private ProductService productService;

	@Autowired
	private EntityManager entityManager;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private JsonMapper jsonMapper;

	@Autowired
	private TransactionTemplate transactionTemplate;

	@Test
	void tellsOfANewProductWithItsWholeState() {
		Product product = this.productService.create(data("COZ-901", "Garrafa térmica 1 L", 10));

		assertThat(news(product.getId())).singleElement().satisfies((event) -> {
			assertThat(event.type()).isEqualTo("product.created");
			assertThat(event.product()).isEqualTo(Map.of("id", product.getId().toString(), "sku", "COZ-901", "name",
					"Garrafa térmica 1 L", "active", true, "minimumStock", 10, "version", 0));
		});
	}

	@Test
	void tellsOfEachChangeWithTheVersionItMade() {
		UUID id = this.productService.create(data("COZ-901", "Garrafa térmica 1 L", 10)).getId();

		this.productService.update(id, 0, data("COZ-902", "Garrafa térmica 2 L", 12));
		this.productService.deactivate(id);
		this.productService.activate(id);

		List<News> news = news(id);
		assertThat(news).extracting(News::type)
			.containsExactly("product.created", "product.updated", "product.updated", "product.updated");
		assertThat(news).extracting((event) -> event.product().get("version")).containsExactly(0, 1, 2, 3);
		assertThat(news).extracting((event) -> event.product().get("active")).containsExactly(true, true, false, true);
		assertThat(news.get(1).product()).containsEntry("sku", "COZ-902")
			.containsEntry("name", "Garrafa térmica 2 L")
			.containsEntry("minimumStock", 12);
	}

	// What does not reach the other services is no news: the price, the first use
	// and an activation that changes nothing.
	@Test
	void saysNothingOfAChangeThatIsNoNews() {
		Product product = this.productService.create(data("COZ-901", "Garrafa térmica 1 L", 10));
		ProductData dearer = new ProductData("COZ-901", "Garrafa térmica 1 L", "Agora em azul", ProductCategory.KITCHEN,
				9990, 10);

		this.productService.update(product.getId(), 0, dearer);
		this.productService.activate(product.getId());
		this.jdbc.sql("UPDATE product SET in_use_since = now(), version = version + 1 WHERE id = ?")
			.param(product.getId())
			.update();

		assertThat(news(product.getId())).extracting(News::type).containsExactly("product.created");
	}

	@Test
	void tellsOfADeletion() {
		Product product = this.productService.create(data("COZ-901", "Garrafa térmica 1 L", 10));
		this.entityManager.clear();

		this.productService.delete(product.getId(), 0, "COZ-901", ACCOUNT);

		assertThat(news(product.getId())).extracting(News::type).containsExactly("product.created", "product.deleted");
		assertThat(news(product.getId()).getLast().product()).containsEntry("sku", "COZ-901");
	}

	// The change and its news are one thing: undone together.
	@Test
	@Transactional(propagation = Propagation.NOT_SUPPORTED)
	void leavesNoNewsOfAChangeThatWasUndone() {
		long before = count();

		assertThatExceptionOfType(SkuInUseException.class)
			.isThrownBy(() -> this.transactionTemplate.executeWithoutResult((status) -> {
				this.productService.create(data("COZ-901", "Garrafa térmica 1 L", 10));
				assertThat(count()).isEqualTo(before + 1);
				this.productService.create(data("COZ-901", "Outra", 0));
			}));

		assertThat(count()).isEqualTo(before);
	}

	private static ProductData data(String sku, String name, int minimumStock) {
		return new ProductData(sku, name, "", ProductCategory.KITCHEN, 8990, minimumStock);
	}

	private long count() {
		return this.jdbc.sql("SELECT count(*) FROM outbox_event").query(Long.class).single();
	}

	@SuppressWarnings("unchecked")
	private List<News> news(UUID productId) {
		return this.jdbc.sql("""
				SELECT type, product FROM outbox_event WHERE product ->> 'id' = ? ORDER BY position
				""")
			.param(productId.toString())
			.query((row, number) -> new News(row.getString("type"),
					this.jsonMapper.readValue(row.getString("product"), Map.class)))
			.list();
	}

	private record News(String type, Map<String, Object> product) {

	}

}
