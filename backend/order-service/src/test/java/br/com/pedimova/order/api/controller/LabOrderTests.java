package br.com.pedimova.order.api.controller;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.SecurityTestConfiguration;
import br.com.pedimova.order.TestIdentityProvider;
import br.com.pedimova.order.core.security.AccessProfile;
import br.com.pedimova.order.domain.model.OrderRecords;
import br.com.pedimova.order.domain.model.OrderRecords.CustomerCopy;
import br.com.pedimova.order.domain.model.OrderRecords.ProductCopy;
import br.com.pedimova.order.domain.service.Masterdata;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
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
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;

/*
 * The orders created in a session of the lab (RN27): everybody sees them, marked, and no
 * number of the shop counts them.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class LabOrderTests {

	private static final String SESSION = "lab-7f3kq2m5xw4tb6ha";

	private static final String ANOTHER = "lab-aaaaaaaaaaaaaaaa";

	private static final UUID CUSTOMER = UUID.randomUUID();

	private static final UUID BOTTLE = UUID.randomUUID();

	@Autowired
	private MockMvcTester mvc;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@MockitoBean
	private Masterdata masterdata;

	@BeforeEach
	void setUp() {
		given(this.masterdata.take(any(), any()))
			.willReturn(new OrderRecords(new CustomerCopy(CUSTOMER, "Maria da Silva", "maria@example.com"),
					Map.of(BOTTLE, new ProductCopy(BOTTLE, "COZ-001", "Garrafa térmica 1 L", 8990))));
	}

	@AfterEach
	void removeTheOrders() {
		new Orders(this.jdbc, this.transaction).removeAll();
	}

	@Test
	void marksAnOrderOfTheLabForEveryone() {
		long number = create("ADMIN", "pedimova.lab=" + SESSION);

		assertThat(this.mvc.get().uri("/orders/{number}", number)).bodyJson()
			.extractingPath("$.labSession")
			.isEqualTo(SESSION);
		assertThat(this.mvc.get().uri("/orders")).bodyJson().extractingPath("$.items[0].labSession").isEqualTo(SESSION);
		assertThat(this.jdbc.sql("SELECT DISTINCT lab_session FROM outbox_event").query(String.class).single())
			.isEqualTo(SESSION);
		// The others need not know what it is to deal with the event.
		assertThat(this.jdbc.sql("SELECT order_state::text FROM outbox_event").query(String.class).single())
			.doesNotContain("lab");
	}

	@Test
	void leavesTheOtherOrdersWithoutAMark() {
		long number = create("ADMIN", null);

		assertThat(this.mvc.get().uri("/orders/{number}", number)).bodyJson().extractingPath("$.labSession").isNull();
		assertThat(this.jdbc.sql("SELECT count(lab_session) FROM outbox_event").query(Integer.class).single()).isZero();
	}

	// The lab is a screen of the ADMIN profile.
	@Test
	void createsAnOrdinaryOrderForAnyOtherProfile() {
		create("ATTENDANT", "pedimova.lab=" + SESSION);

		assertThat(labSessions()).containsExactly("none");
	}

	@ParameterizedTest
	@ValueSource(strings = { "pedimova.lab=lab-7F3K", "pedimova.lab=' OR 1=1", "other=lab-7f3kq2m5xw4tb6ha",
			"pedimova.lab=lab-7f3kq2m5xw4tb6ha7", "pedimova.lab=" })
	void ignoresWhatIsNoSession(String baggage) {
		create("ADMIN", baggage);

		assertThat(labSessions()).containsExactly("none");
	}

	@Test
	void findsTheOrdersOfTheLabAndTheOthers() {
		long mine = create("ADMIN", "pedimova.lab=" + SESSION);
		long another = create("ADMIN", "pedimova.lab=" + ANOTHER);
		long ordinary = create("ADMIN", null);

		assertThat(numbers("")).containsExactlyInAnyOrder(mine, another, ordinary);
		assertThat(numbers("lab=true")).containsExactlyInAnyOrder(mine, another);
		assertThat(numbers("lab=false")).containsExactly(ordinary);
		assertThat(numbers("labSession=" + SESSION)).containsExactly(mine);
	}

	// Each number of the panel is a list one can open, with lab=false.
	@Test
	void countsNoOrderOfTheLab() {
		create("ADMIN", "pedimova.lab=" + SESSION);
		create("ADMIN", null);
		create("ATTENDANT", null);

		assertThat(this.mvc.get().uri("/orders/indicators")).bodyJson().isLenientlyEqualTo("""
				{ "createdOrders": 2 }
				""");
		assertThat(numbers("lab=false")).hasSize(2);
		assertThat(this.mvc.get().uri("/orders/customers?customerId={customer}", CUSTOMER)).bodyJson()
			.extractingPath("$[0].orders")
			.isEqualTo(2);
	}

	private long create(String profile, String baggage) {
		MvcTestResult created = this.mvc.post()
			.uri("/orders")
			.header(HttpHeaders.AUTHORIZATION,
					"Bearer " + TestIdentityProvider.tokenFor(AccessProfile.valueOf(profile)))
			.header("Idempotency-Key", UUID.randomUUID())
			.headers((headers) -> {
				if (baggage != null) {
					headers.set("baggage", baggage);
				}
			})
			.contentType(MediaType.APPLICATION_JSON)
			.content("""
					{ "customerId": "%s", "paymentMethod": "PIX", "items": [{ "productId": "%s", "quantity": 1 }] }
					""".formatted(CUSTOMER, BOTTLE))
			.exchange();
		assertThat(created).hasStatus(HttpStatus.CREATED);
		return JsonPath.<Number>read(bodyOf(created), "$.number").longValue();
	}

	private List<Long> numbers(String query) {
		return JsonPath
			.<List<Number>>read(bodyOf(this.mvc.get().uri("/orders?" + query).exchange()), "$.items[*].number")
			.stream()
			.map(Number::longValue)
			.toList();
	}

	private List<String> labSessions() {
		return this.jdbc.sql("SELECT coalesce(lab_session, 'none') FROM customer_order").query(String.class).list();
	}

	private static String bodyOf(MvcTestResult result) {
		return new String(result.getResponse().getContentAsByteArray(), java.nio.charset.StandardCharsets.UTF_8);
	}

}
