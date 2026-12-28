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

	@Test
	void takesTheAddressesOfTheContainers() {
		ServiceAddresses addresses = new ServiceAddresses(MASTERDATA, INVENTORY);

		assertThat(addresses.masterdata().getPort()).isEqualTo(8081);
		assertThat(addresses.inventory().getPort()).isEqualTo(8082);
	}

	// Better not to start than to answer 503 to every call.
	@ParameterizedTest
	@NullSource
	@ValueSource(strings = { "", "masterdata-service:8081", "/masterdata" })
	void refusesWhatIsNoAddress(URI address) {
		assertThatIllegalArgumentException().isThrownBy(() -> new ServiceAddresses(address, INVENTORY))
			.withMessageContaining("pedimova.services.masterdata");
		assertThatIllegalArgumentException().isThrownBy(() -> new ServiceAddresses(MASTERDATA, address))
			.withMessageContaining("pedimova.services.inventory");
	}

}
