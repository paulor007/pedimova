package br.com.pedimova.ops.domain.model;

/**
 * A message in a dead letter queue, with what its service said of the failure.
 *
 * @param recorded whether the trail has the event it tells
 * @param delivery null when the service said nothing, as in a message from before the
 * trail
 * @param reserved whether it is for somebody else to decide: another session of the lab
 * made it fail and is still open (RN30)
 */
public record DeadLetter(DeadMessage message, boolean recorded, Delivery delivery, boolean reserved) {

}
