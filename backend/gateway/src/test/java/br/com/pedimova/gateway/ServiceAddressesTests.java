package br.com.pedimova.gateway;

import java.net.URI;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class ServiceAddressesTests {

	private static final URI MASTERDATA = URI.create("http://masterdata-service:8081");

	private static final URI INVENTORY = URI.create("http://inventory-service:8082");

	private static final URI ORDERS = URI.create("http://order-service:8083");

	private static final URI PAYMENTS = URI.create("http://payment-service:8084");

	private static final URI NOTIFICATIONS = URI.create("http://notification-service:8086");

	private static final URI OPS = URI.create("http://ops-service:8087");

	private static final URI PROVIDER = URI.create("http://payment-provider:8085");

	@Test
	void takesTheAddressesOfTheContainers() {
		ServiceAddresses addresses = new ServiceAddresses(MASTERDATA, INVENTORY, ORDERS, PAYMENTS, NOTIFICATIONS, OPS,
				PROVIDER);

		assertThat(addresses.masterdata().getPort()).isEqualTo(8081);
		assertThat(addresses.inventory().getPort()).isEqualTo(8082);
		assertThat(addresses.orders().getPort()).isEqualTo(8083);
		assertThat(addresses.payments().getPort()).isEqualTo(8084);
		assertThat(addresses.notifications().getPort()).isEqualTo(8086);
		assertThat(addresses.ops().getPort()).isEqualTo(8087);
		assertThat(addresses.provider().getPort()).isEqualTo(8085);
	}

	// Better not to start than to answer 503 to every call.
	@ParameterizedTest
	@NullSource
	@ValueSource(strings = { "", "masterdata-service:8081", "/masterdata" })
	void refusesWhatIsNoAddress(URI address) {
		assertThatIllegalArgumentException()
			.isThrownBy(() -> new ServiceAddresses(address, INVENTORY, ORDERS, PAYMENTS, NOTIFICATIONS, OPS, PROVIDER))
			.withMessageContaining("pedimova.services.masterdata");
		assertThatIllegalArgumentException()
			.isThrownBy(() -> new ServiceAddresses(MASTERDATA, address, ORDERS, PAYMENTS, NOTIFICATIONS, OPS, PROVIDER))
			.withMessageContaining("pedimova.services.inventory");
		assertThatIllegalArgumentException()
			.isThrownBy(
					() -> new ServiceAddresses(MASTERDATA, INVENTORY, address, PAYMENTS, NOTIFICATIONS, OPS, PROVIDER))
			.withMessageContaining("pedimova.services.orders");
		assertThatIllegalArgumentException()
			.isThrownBy(
					() -> new ServiceAddresses(MASTERDATA, INVENTORY, ORDERS, address, NOTIFICATIONS, OPS, PROVIDER))
			.withMessageContaining("pedimova.services.payments");
		assertThatIllegalArgumentException()
			.isThrownBy(() -> new ServiceAddresses(MASTERDATA, INVENTORY, ORDERS, PAYMENTS, address, OPS, PROVIDER))
			.withMessageContaining("pedimova.services.notifications");
		assertThatIllegalArgumentException().isThrownBy(
				() -> new ServiceAddresses(MASTERDATA, INVENTORY, ORDERS, PAYMENTS, NOTIFICATIONS, address, PROVIDER))
			.withMessageContaining("pedimova.services.ops");
		assertThatIllegalArgumentException()
			.isThrownBy(
					() -> new ServiceAddresses(MASTERDATA, INVENTORY, ORDERS, PAYMENTS, NOTIFICATIONS, OPS, address))
			.withMessageContaining("pedimova.services.provider");
	}

}
