package br.com.pedimova.provider;

import java.util.Arrays;
import java.util.Optional;

import br.com.pedimova.provider.Charge.Refusal;

/**
 * The only cards the provider knows. They are numbers published for tests, which no bank
 * gives to anyone, and each one always has the same answer.
 */
enum TestCard {

	APPROVED_VISA("4111111111111111", null), APPROVED_MASTERCARD("5555555555554444", null),
	WITHOUT_LIMIT("4000000000009995", Refusal.INSUFFICIENT_LIMIT),
	REFUSED("4000000000000002", Refusal.REFUSED_BY_ISSUER);

	private final String number;

	private final Refusal refusal;

	TestCard(String number, Refusal refusal) {
		this.number = number;
		this.refusal = refusal;
	}

	static Optional<TestCard> withNumber(String number) {
		return Arrays.stream(values()).filter((card) -> card.number.equals(number)).findFirst();
	}

	String lastDigits() {
		return this.number.substring(this.number.length() - 4);
	}

	/** Why a charge with it is declined; null when it is paid. */
	Refusal refusal() {
		return this.refusal;
	}

}
