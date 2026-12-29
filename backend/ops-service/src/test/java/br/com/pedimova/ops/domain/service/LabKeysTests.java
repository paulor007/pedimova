package br.com.pedimova.ops.domain.service;

import java.util.stream.Stream;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/*
 * The key of a session of the lab and its code (ADR 0035).
 */
class LabKeysTests {

	// The same key has the same code in LabSessionTests of the gateway: without that, no
	// session would be found.
	@Test
	void findsTheCodeThatTheGatewayFinds() {
		assertThat(LabKeys.codeOf("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8")).isEqualTo("lab-5kdgu5l6jq4lvp5i");
	}

	// The gateway takes no other form.
	@Test
	void makesAKeyThatNobodyHad() {
		assertThat(Stream.generate(LabKeys::newKey).limit(1000)).doesNotHaveDuplicates()
			.allMatch((key) -> key.matches("[A-Za-z0-9_-]{43}"))
			.extracting(LabKeys::codeOf)
			.doesNotHaveDuplicates()
			.allMatch((code) -> code.matches("lab-[a-z2-7]{16}"));
	}

}
