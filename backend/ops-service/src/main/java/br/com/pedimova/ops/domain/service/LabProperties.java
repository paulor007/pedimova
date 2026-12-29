package br.com.pedimova.ops.domain.service;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The limits of the lab, under pedimova.lab (RN29 and RN31).
 *
 * @param places how many sessions may be open at once
 * @param idle after how long without use a session is over
 * @param faultDuration after how long a fault turns itself off
 */
@ConfigurationProperties("pedimova.lab")
public record LabProperties(int places, Duration idle, Duration faultDuration) {

	public LabProperties {
		if (places < 1) {
			throw new IllegalArgumentException("pedimova.lab.places must be at least one");
		}
		if (idle == null || !idle.isPositive() || faultDuration == null || !faultDuration.isPositive()) {
			throw new IllegalArgumentException("pedimova.lab.idle and pedimova.lab.fault-duration must be positive");
		}
	}

}
