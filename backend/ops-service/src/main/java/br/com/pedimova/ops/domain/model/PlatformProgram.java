package br.com.pedimova.ops.domain.model;

import java.util.Arrays;
import java.util.Optional;

/**
 * The programs of the platform that whoever takes care of it watches (RF29), in the order
 * an order goes through them.
 */
public enum PlatformProgram {

	GATEWAY("gateway"),

	MASTERDATA("masterdata-service"),

	INVENTORY("inventory-service"),

	ORDERS("order-service"),

	PAYMENTS("payment-service"),

	/** The simulated one, which stands for a company of its own (ADR 0025). */
	PAYMENT_PROVIDER("payment-provider"),

	NOTIFICATIONS("notification-service"),

	OPS("ops-service");

	private final String programName;

	PlatformProgram(String programName) {
		this.programName = programName;
	}

	/** The name it goes by in the metrics and in the containers, as in order-service. */
	public String programName() {
		return this.programName;
	}

	/**
	 * The program this one stops calling when it does not answer, through a circuit
	 * breaker; empty when it has none.
	 */
	public Optional<PlatformProgram> circuitTo() {
		return switch (this) {
			case ORDERS -> Optional.of(MASTERDATA);
			case PAYMENTS -> Optional.of(PAYMENT_PROVIDER);
			default -> Optional.empty();
		};
	}

	/** The program with this name, or empty when there is none. */
	public static Optional<PlatformProgram> named(String programName) {
		return Arrays.stream(values()).filter((program) -> program.programName.equals(programName)).findFirst();
	}

}
