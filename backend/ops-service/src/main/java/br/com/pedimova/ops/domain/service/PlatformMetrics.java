package br.com.pedimova.ops.domain.service;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import br.com.pedimova.ops.domain.model.CallNumbers;
import br.com.pedimova.ops.domain.model.PlatformProgram;
import br.com.pedimova.ops.domain.model.QueueLoad;

/**
 * The numbers that the programs and RabbitMQ keep telling (ADR 0031).
 */
public interface PlatformMetrics {

	/** The last calls of each program that had any; empty when they cannot be read. */
	Optional<Map<PlatformProgram, CallNumbers>> calls();

	/** Every queue of the events; empty when they cannot be read. */
	Optional<List<QueueLoad>> queues();

}
