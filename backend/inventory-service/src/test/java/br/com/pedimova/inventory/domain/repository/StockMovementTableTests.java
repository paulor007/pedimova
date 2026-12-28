package br.com.pedimova.inventory.domain.repository;

import java.util.UUID;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.Stock;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.assertj.core.api.Assertions.assertThatNoException;

/*
 * What the history of the stock refuses by itself, checked with plain SQL: these rules
 * hold whoever writes.
 */
@SpringBootTest
@Transactional
@Import(PostgresTestConfiguration.class)
class StockMovementTableTests {

	@Autowired
	private JdbcClient jdbc;

	private UUID product;

	@BeforeEach
	void aProductInUse() {
		this.product = new Stock(this.jdbc).product("COZ-001", "Garrafa térmica 1 L", 10, 5, 2);
	}

	@ParameterizedTest
	@CsvSource({ "ENTRY,OUT,1,3,Compra,stock_movement_adjustment_valid",
			"LOSS,IN,1,3,Quebra,stock_movement_adjustment_valid", "GIFT,IN,1,3,Brinde,stock_movement_adjustment_valid",
			"ENTRY,IN,0,3,Compra,stock_movement_quantity_in_range",
			"ENTRY,IN,1000001,3,Compra,stock_movement_quantity_in_range",
			"LOSS,OUT,1,-1,Quebra,stock_movement_available_not_negative",
			"ENTRY,IN,1,3,'  ',stock_movement_reason_present" })
	void refusesAMovementOutOfTheRules(String type, String direction, int quantity, int after, String reason,
			String constraint) {
		refused(() -> insert(this.product, type, direction, quantity, after, reason), constraint);
	}

	// RN17, also for whoever writes straight to the table.
	@Test
	void refusesAMovementOfAProductWhoseUseIsNotRegistered() {
		UUID unused = new Stock(this.jdbc).product("ELE-002", "Liquidificador 900 W", 4);

		refused(() -> insert(unused, "ENTRY", "IN", 1, 1, "Compra"), "stock_movement_only_in_use");
	}

	@Test
	void takesAMovementOfAProductInUse() {
		assertThatNoException().isThrownBy(() -> insert(this.product, "ENTRY", "IN", 1, 4, "Compra"));
	}

	@ParameterizedTest
	@CsvSource({ "UPDATE stock_movement SET reason = 'Outro',stock_movement_protected",
			"DELETE FROM stock_movement,stock_movement_protected", "TRUNCATE stock_movement,stock_movement_protected",
			"UPDATE stock_item SET use_registered_at = NULL,stock_item_protected",
			"UPDATE stock_item SET use_registered_at = now() + interval '1 day',stock_item_protected",
			"DELETE FROM stock_item,stock_movement_product_fk" })
	void neverRewritesTheHistory(String statement, String constraint) {
		insert(this.product, "ENTRY", "IN", 1, 4, "Compra");

		refused(() -> this.jdbc.sql(statement).update(), constraint);
	}

	private static void refused(org.assertj.core.api.ThrowableAssert.ThrowingCallable write, String constraint) {
		assertThatExceptionOfType(DataIntegrityViolationException.class).isThrownBy(write)
			.satisfies((ex) -> org.assertj.core.api.Assertions
				.assertThat(((org.postgresql.util.PSQLException) ex.getMostSpecificCause()).getServerErrorMessage()
					.getConstraint())
				.isEqualTo(constraint));
	}

	private void insert(UUID product, String type, String direction, int quantity, int after, String reason) {
		this.jdbc.sql("""
				INSERT INTO stock_movement (id, product_id, kind, adjustment_type, direction, quantity,
				                            available_after, reason, account_id, account_name, idempotency_key)
				VALUES (uuidv7(), ?, 'ADJUSTMENT', ?, ?, ?, ?, ?, 'conta', 'Joana Ribeiro', gen_random_uuid())
				""").params(product, type, direction, quantity, after, reason).update();
	}

}
