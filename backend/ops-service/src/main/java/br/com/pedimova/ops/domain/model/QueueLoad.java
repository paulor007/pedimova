package br.com.pedimova.ops.domain.model;

/**
 * How many messages a queue has (RF29).
 *
 * @param ready waiting for the service to take them
 * @param processing with the service, which has not said yet that it dealt with them
 * @param retrying that failed and wait for the next attempt
 * @param dead that failed for good, in the dead letter queue
 * @param readers how many programs read the queue; nobody does while the service is down
 */
public record QueueLoad(EventQueue queue, long ready, long processing, long retrying, long dead, long readers) {

}
