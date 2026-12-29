package br.com.pedimova.ops.domain.model;

/**
 * What the trail filters by (RF27); null does not filter.
 *
 * @param orderNumber the events of one order
 * @param type the events of one type
 * @param status the events that stand so in at least one service
 */
public record TrailFilter(Long orderNumber, EventType type, DeliveryStatus status) {

}
