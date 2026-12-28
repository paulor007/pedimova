package br.com.pedimova.inventory.domain.repository;

import java.util.UUID;

import br.com.pedimova.inventory.PostgresTestConfiguration;
import br.com.pedimova.inventory.SecurityTestConfiguration;
import br.com.pedimova.inventory.Stock;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

/*
 * What the database refuses by itself, checked with plain SQL: these rules hold whoever
 * writes.
 */
@SpringBootTest
@Transactional
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class StockItemTableTests {

	@Autowired
	private JdbcClient jdbc;

	@ParameterizedTest
	@CsvSource({ "physical = 1,stock_item_available_not_negative", "physical = -1,stock_item_",
			"physical = 1000000001,stock_item_physical_in_range", "reserved = -1,stock_item_reserved_not_negative",
			"reserved = 6,stock_item_available_not_negative",
			"minimum_stock = -1,stock_item_minimum_stock_not_negative",
			"use_registered_at = NULL,UPDATE on stock_item is not allowed",
			"deleted_at = now(),stock_item_in_use_not_deleted" })
	void refusesABalanceOutOfTheRules(String change, String constraint) {
		UUID id = new Stock(this.jdbc).product("COZ-001", "Garrafa térmica 1 L", 10, 5, 2);

		assertThatExceptionOfType(DataIntegrityViolationException.class).isThrownBy(() -> update(id, change))
			.withMessageContaining(constraint);
	}

	@Test
	void calculatesWhatIsAvailable() {
		UUID id = new Stock(this.jdbc).product("COZ-001", "Garrafa térmica 1 L", 10, 5, 2);

		update(id, "physical = 9");

		assertThat(this.jdbc.sql("SELECT available FROM stock_item WHERE product_id = ?")
			.param(id)
			.query(Integer.class)
			.single()).isEqualTo(7);
	}

	// RN17: units come only after the use is registered in the masterdata service.
	@Test
	void refusesUnitsOfAProductNotInUse() {
		UUID id = new Stock(this.jdbc).product("COZ-001", "Garrafa térmica 1 L", 10);

		assertThatExceptionOfType(DataIntegrityViolationException.class).isThrownBy(() -> update(id, "physical = 1"))
			.withMessageContaining("stock_item_units_only_in_use");
	}

	private void update(UUID id, String change) {
		this.jdbc.sql("UPDATE stock_item SET " + change + " WHERE product_id = ?").param(id).update();
	}

}
