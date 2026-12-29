package br.com.pedimova.ops.api.model;

/**
 * How many messages failed for good and wait for someone to decide.
 */
public record DeadLetterCountModel(int total) {

}
