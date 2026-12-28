package br.com.pedimova.order.domain.model;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

/**
 * What went back to the customer of a cancelled order (RF22).
 *
 * @param at when the provider gave it back
 * @param amountCents how much, which is always all that was paid
 * @param late whether the payment had come after the end of the order (RN22)
 */
@Embeddable
public record Refund(@Column(name = "refunded_at") Instant at, @Column(name = "refunded_cents") Long amountCents,
		@Column(name = "refund_late") Boolean late) {
}
