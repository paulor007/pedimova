package br.com.pedimova.payment.domain.service;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The deadlines of the payments, under pedimova.payments.
 *
 * @param pixValidity for how long a PIX may be paid (RN10)
 * @param chargeDeadline for how long the provider is asked for a charge before the order
 * is given up (RN20)
 * @param labPixValidity for how long a PIX of the lab may be paid: whoever is there wants
 * to see it expire
 */
@ConfigurationProperties("pedimova.payments")
public record PaymentProperties(Duration pixValidity, Duration chargeDeadline, Duration labPixValidity) {

	public PaymentProperties {
		if (pixValidity == null || pixValidity.toSeconds() < 1) {
			throw new IllegalArgumentException("pedimova.payments.pix-validity must be at least a second");
		}
		if (chargeDeadline == null || chargeDeadline.toSeconds() < 1) {
			throw new IllegalArgumentException("pedimova.payments.charge-deadline must be at least a second");
		}
		if (labPixValidity == null || labPixValidity.toSeconds() < 1) {
			throw new IllegalArgumentException("pedimova.payments.lab-pix-validity must be at least a second");
		}
	}

}
