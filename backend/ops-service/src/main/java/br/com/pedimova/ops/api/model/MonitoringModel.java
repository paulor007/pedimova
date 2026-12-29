package br.com.pedimova.ops.api.model;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import br.com.pedimova.ops.domain.model.CallNumbers;
import br.com.pedimova.ops.domain.model.Circuit;
import br.com.pedimova.ops.domain.model.PlatformHealth;
import br.com.pedimova.ops.domain.model.PlatformProgram;
import br.com.pedimova.ops.domain.model.PlatformService;
import br.com.pedimova.ops.domain.model.ProgramHealth;
import br.com.pedimova.ops.domain.model.ProgramStatus;
import br.com.pedimova.ops.domain.model.QueueLoad;

/**
 * How the platform is (T15).
 *
 * @param queues null when nobody can say how they are
 */
public record MonitoringModel(Instant checkedAt, List<ProgramModel> programs, List<CircuitModel> circuits,
		List<QueueModel> queues) {

	public static MonitoringModel of(PlatformHealth health) {
		return new MonitoringModel(health.at(), health.programs().stream().map(ProgramModel::of).toList(),
				health.circuits().stream().map(CircuitModel::of).toList(),
				(health.queues() != null) ? health.queues().stream().map(QueueModel::of).toList() : null);
	}

	private static Long millisOf(Duration time) {
		return (time != null) ? time.toMillis() : null;
	}

	/**
	 * A program.
	 *
	 * @param answerMs how long it took to say that it is well; null when it did not
	 * @param calls what it answered in the last five minutes; null when not known
	 */
	public record ProgramModel(PlatformProgram program, ProgramStatus status, Long answerMs, CallsModel calls) {

		static ProgramModel of(ProgramHealth health) {
			return new ProgramModel(health.program(), health.status(), millisOf(health.answerTime()),
					(health.calls() != null) ? CallsModel.of(health.calls()) : null);
		}

	}

	/**
	 * The calls of a program.
	 *
	 * @param errorRate from 0 to 1
	 * @param p95Ms how long 95 in each 100 took at most; null when there was none
	 */
	public record CallsModel(long count, double errorRate, Long p95Ms) {

		static CallsModel of(CallNumbers calls) {
			return new CallsModel(calls.calls(), calls.errorRate(), millisOf(calls.slowest()));
		}

	}

	/**
	 * A circuit breaker.
	 *
	 * @param session the session of the lab it is of, by its code; null for the one that
	 * everybody uses (RN28)
	 * @param state null when its program does not say how it is
	 */
	public record CircuitModel(PlatformProgram origin, PlatformProgram destination, String session, Circuit.State state,
			int calls, int failures) {

		public static CircuitModel of(Circuit circuit) {
			return new CircuitModel(circuit.origin(), circuit.destination(), circuit.session(), circuit.state(),
					circuit.calls(), circuit.failures());
		}

	}

	/**
	 * A queue, by its name in RabbitMQ.
	 *
	 * @param service who reads it
	 */
	public record QueueModel(String queue, PlatformService service, long ready, long processing, long retrying,
			long dead, long readers) {

		static QueueModel of(QueueLoad load) {
			return new QueueModel(load.queue().queueName(), load.queue().service(), load.ready(), load.processing(),
					load.retrying(), load.dead(), load.readers());
		}

	}

}
