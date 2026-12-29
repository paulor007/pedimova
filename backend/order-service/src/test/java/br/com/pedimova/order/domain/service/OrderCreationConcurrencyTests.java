package br.com.pedimova.order.domain.service;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import br.com.pedimova.order.Orders;
import br.com.pedimova.order.PostgresTestConfiguration;
import br.com.pedimova.order.core.security.AccessProfile;
import br.com.pedimova.order.domain.model.Account;
import br.com.pedimova.order.domain.model.OrderDraft;
import br.com.pedimova.order.domain.model.OrderDraft.Line;
import br.com.pedimova.order.domain.model.OrderRecords;
import br.com.pedimova.order.domain.model.OrderRecords.CustomerCopy;
import br.com.pedimova.order.domain.model.OrderRecords.ProductCopy;
import br.com.pedimova.order.domain.model.PaymentMethod;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.RepeatedTest;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;

/*
 * The same order asked for several times at the same instant (RN12). Every request gets
 * past the first look at the key before any of them writes: the database decides.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
class OrderCreationConcurrencyTests {

	private static final int REQUESTS = 6;

	@Autowired
	private OrderCreationService orderCreationService;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private TransactionTemplate transaction;

	@MockitoBean
	private Masterdata masterdata;

	@AfterEach
	void removeTheOrders() {
		new Orders(this.jdbc, this.transaction).removeAll();
	}

	@RepeatedTest(3)
	void createsOneOrderAndAnswersItToEveryone() throws Exception {
		UUID customer = UUID.randomUUID();
		UUID product = UUID.randomUUID();
		CyclicBarrier together = new CyclicBarrier(REQUESTS);
		given(this.masterdata.take(any(), any())).willAnswer((call) -> {
			together.await();
			return new OrderRecords(new CustomerCopy(customer, "Ana", "ana@example.com"),
					Map.of(product, new ProductCopy(product, "ESC-010", "Caderno", 2590)));
		});
		OrderDraft draft = new OrderDraft(customer, List.of(new Line(product, 2)), PaymentMethod.PIX, null);
		Account account = new Account("someone", "Bruno", AccessProfile.ATTENDANT);
		UUID key = UUID.randomUUID();

		Set<Long> numbers = new HashSet<>();
		try (ExecutorService requests = Executors.newFixedThreadPool(REQUESTS)) {
			List<Future<Long>> answers = new ArrayList<>();
			for (int i = 0; i < REQUESTS; i++) {
				answers.add(
						requests.submit(() -> this.orderCreationService.create(key, draft, account, null).getNumber()));
			}
			for (Future<Long> answer : answers) {
				numbers.add(answer.get());
			}
		}

		assertThat(numbers).hasSize(1);
		assertThat(this.jdbc.sql("SELECT number FROM customer_order").query(Long.class).list())
			.containsExactlyElementsOf(numbers);
	}

}
