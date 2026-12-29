package br.com.pedimova.ops.core.tracing;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The session of the lab in the header of a message.
 */
class LabBaggageTests {

	@ParameterizedTest
	@ValueSource(strings = { "pedimova.lab=lab-7f3kq2m5xw4tb6ha", "a=1, pedimova.lab=lab-7f3kq2m5xw4tb6ha;p=1 ,b=2" })
	void findsTheSession(String header) {
		assertThat(LabBaggage.in(header)).isEqualTo("lab-7f3kq2m5xw4tb6ha");
	}

	@ParameterizedTest
	@NullSource
	@ValueSource(strings = { "", "pedimova.lab", "pedimova.lab=", "pedimova.lab=lab-1", "another=lab-7f3kq2m5xw4tb6ha",
			"pedimova.lab=lab-7f3kq2m5xw4tb6ha' OR 1=1", "x-pedimova.lab=lab-7f3kq2m5xw4tb6ha" })
	void findsNoneInAnythingElse(String header) {
		assertThat(LabBaggage.in(header)).isNull();
	}

	@Test
	void hasNoneOutsideARequest() {
		assertThat(LabBaggage.current()).isNull();
	}

}
