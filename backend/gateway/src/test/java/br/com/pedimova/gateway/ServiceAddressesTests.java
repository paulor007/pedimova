package br.com.pedimova.gateway;

import java.net.URI;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class ServiceAddressesTests {

	@Test
	void takesTheAddressOfAContainer() {
		assertThat(new ServiceAddresses(URI.create("http://masterdata-service:8081")).masterdata().getPort())
			.isEqualTo(8081);
	}

	// Better not to start than to answer 503 to every call.
	@ParameterizedTest
	@NullSource
	@ValueSource(strings = { "", "masterdata-service:8081", "/masterdata" })
	void refusesWhatIsNoAddress(URI address) {
		assertThatIllegalArgumentException().isThrownBy(() -> new ServiceAddresses(address))
			.withMessageContaining("pedimova.services.masterdata");
	}

}
