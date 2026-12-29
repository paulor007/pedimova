package br.com.pedimova.ops.domain.model;

import java.time.Instant;
import java.util.List;

/**
 * How the platform is at a moment (T15).
 *
 * @param queues null when nobody can say how they are
 */
public record PlatformHealth(Instant at, List<ProgramHealth> programs, List<Circuit> circuits, List<QueueLoad> queues) {

}
