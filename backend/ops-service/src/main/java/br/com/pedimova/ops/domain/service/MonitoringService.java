package br.com.pedimova.ops.domain.service;

import java.time.Clock;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Collectors;

import br.com.pedimova.ops.domain.model.CallNumbers;
import br.com.pedimova.ops.domain.model.Circuit;
import br.com.pedimova.ops.domain.model.PlatformHealth;
import br.com.pedimova.ops.domain.model.PlatformProgram;
import br.com.pedimova.ops.domain.model.ProgramHealth;
import br.com.pedimova.ops.domain.model.QueueLoad;

import org.springframework.stereotype.Service;

/**
 * How the platform is now (RF29, ADR 0034). Everything is asked at the same time, each
 * thing with a time limit of its own: a program that does not answer is what this is here
 * to show, and delays nobody else.
 */
@Service
public class MonitoringService {

	private final ProgramProbe programProbe;

	private final PlatformMetrics platformMetrics;

	private final LabService labService;

	private final Clock clock;

	MonitoringService(ProgramProbe programProbe, PlatformMetrics platformMetrics, LabService labService, Clock clock) {
		this.programProbe = programProbe;
		this.platformMetrics = platformMetrics;
		this.labService = labService;
		this.clock = clock;
	}

	public PlatformHealth now() {
		try (ExecutorService asking = Executors.newVirtualThreadPerTaskExecutor()) {
			var calls = CompletableFuture.supplyAsync(this.platformMetrics::calls, asking);
			var queues = CompletableFuture.supplyAsync(this.platformMetrics::queues, asking);
			var answers = Arrays.stream(PlatformProgram.values())
				.map((program) -> CompletableFuture.supplyAsync(() -> answerOf(program), asking))
				.toList();
			List<Answer> answered = answers.stream().map(CompletableFuture::join).toList();
			Optional<Map<PlatformProgram, CallNumbers>> numbers = calls.join();
			List<QueueLoad> loads = queues.join().orElse(null);
			return new PlatformHealth(this.clock.instant(), answered.stream()
				.map((answer) -> ProgramHealth.of(answer.program(), answer.time(),
						numbers.map((all) -> all.getOrDefault(answer.program(), CallNumbers.NONE)).orElse(null)))
				.toList(), current(answered.stream().flatMap((answer) -> answer.circuits().stream()).toList()), loads);
		}
	}

	// The service that has the circuits does not know which sessions of the lab are over,
	// and keeps theirs for a while.
	private List<Circuit> current(List<Circuit> circuits) {
		Set<String> sessions = circuits.stream()
			.map(Circuit::session)
			.filter(Objects::nonNull)
			.collect(Collectors.toSet());
		if (sessions.isEmpty()) {
			return circuits;
		}
		Set<String> open = this.labService.openAmong(sessions);
		return circuits.stream()
			.filter((circuit) -> circuit.session() == null || open.contains(circuit.session()))
			.toList();
	}

	private Answer answerOf(PlatformProgram program) {
		List<Circuit> circuits = program.circuitTo()
			.map((destination) -> this.programProbe.circuitsOf(program)
				.orElseGet(() -> List.of(Circuit.unknown(program, destination))))
			.orElse(List.of());
		return new Answer(program, this.programProbe.answerTimeOf(program).orElse(null), circuits);
	}

	private record Answer(PlatformProgram program, Duration time, List<Circuit> circuits) {

	}

}
