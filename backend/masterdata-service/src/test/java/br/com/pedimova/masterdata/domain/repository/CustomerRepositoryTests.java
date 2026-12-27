package br.com.pedimova.masterdata.domain.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import br.com.pedimova.masterdata.PostgresTestConfiguration;
import br.com.pedimova.masterdata.domain.model.Address;
import br.com.pedimova.masterdata.domain.model.BrazilianState;
import br.com.pedimova.masterdata.domain.model.Customer;
import br.com.pedimova.masterdata.domain.model.CustomerData;
import br.com.pedimova.masterdata.domain.model.CustomerKind;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

/*
 * The entity reads every column of a row written with plain SQL, the address
 * included: names, types, the kind and the state line up between Java and
 * the table.
 */
@SpringBootTest
@Import(PostgresTestConfiguration.class)
@Transactional
class CustomerRepositoryTests {

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private CustomerRepository repository;

	@Test
	void readsEveryColumnOfARow() {
		UUID id = this.jdbc.sql("""
				INSERT INTO customer (kind, name, document, email, phone, postal_code, street, number,
				                      complement, district, city, state, active)
				VALUES ('COMPANY', 'Comercial Horizonte Ltda', '12ABC34501DE35', 'compras@example.com',
				        '3132101234', '30130010', 'Avenida Afonso Pena', '1500', 'Sala 3', 'Centro',
				        'Belo Horizonte', 'MG', false)
				RETURNING id
				""").query(UUID.class).single();

		Customer customer = this.repository.findById(id).orElseThrow();

		assertThat(customer.getKind()).isEqualTo(CustomerKind.COMPANY);
		assertThat(customer.getName()).isEqualTo("Comercial Horizonte Ltda");
		assertThat(customer.getDocument()).isEqualTo("12ABC34501DE35");
		assertThat(customer.getEmail()).isEqualTo("compras@example.com");
		assertThat(customer.getPhone()).isEqualTo("3132101234");
		assertThat(customer.getAddress()).isEqualTo(new Address("30130010", "Avenida Afonso Pena", "1500", "Sala 3",
				"Centro", "Belo Horizonte", BrazilianState.MG));
		assertThat(customer.isActive()).isFalse();
		assertThat(customer.getCreatedAt()).isNotNull().isEqualTo(customer.getUpdatedAt());
		assertThat(customer.getVersion()).isZero();
	}

	// The spaces around the texts, and a complement with nothing written,
	// show what the entity takes out.
	@Test
	void savesANewCustomerWithWhatTheDatabaseDecides() {
		Customer customer = this.repository.saveAndFlush(new Customer(maria()));

		assertThat(customer.getId().version()).isEqualTo(7);
		assertThat(customer.getName()).isEqualTo("Maria da Silva");
		assertThat(customer.getAddress()).isEqualTo(new Address("30130010", "Avenida Afonso Pena", "1500", null,
				"Centro", "Belo Horizonte", BrazilianState.MG));
		assertThat(customer.isActive()).isTrue();
		assertThat(customer.getVersion()).isZero();
		assertThat(customer.getCreatedAt()).isNotNull().isEqualTo(customer.getUpdatedAt());
	}

	@Test
	void countsEveryChangeInTheVersion() {
		Customer customer = this.repository.saveAndFlush(new Customer(maria()));

		customer.deactivate();
		this.repository.flush();

		assertThat(customer.getVersion()).isEqualTo(1);
	}

	// As with products: the right version is not enough to delete one in use.
	@Test
	void deletesOnlyWhatWasNeverUsed() {
		Customer customer = this.repository.saveAndFlush(new Customer(maria()));
		assertThat(this.repository.markInUse(customer.getId())).isEqualTo(1);

		assertThat(this.repository.deleteUnused(customer.getId(), 1)).isZero();
		assertThat(this.repository.findById(customer.getId())).get().returns(true, Customer::isInUse);
	}

	private static CustomerData maria() {
		return new CustomerData(CustomerKind.PERSON, " Maria da Silva ", "52998224725", "maria@example.com",
				"31998765432", new Address("30130010", " Avenida Afonso Pena ", " 1500 ", "  ", " Centro ",
						" Belo Horizonte ", BrazilianState.MG));
	}

}
