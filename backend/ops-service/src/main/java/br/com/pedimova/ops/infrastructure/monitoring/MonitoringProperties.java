package br.com.pedimova.ops.infrastructure.monitoring;

import java.net.URI;
import java.util.Arrays;
import java.util.Map;

import br.com.pedimova.ops.domain.model.PlatformProgram;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where to ask how the platform is (application.properties).
 *
 * @param programs the address of each program
 * @param prometheus the address of Prometheus, which has the metrics
 */
@ConfigurationProperties("pedimova.monitoring")
record MonitoringProperties(Map<PlatformProgram, URI> programs, URI prometheus) {

	MonitoringProperties {
		programs = Map.copyOf(programs);
		if (!programs.keySet().containsAll(Arrays.asList(PlatformProgram.values()))) {
			throw new IllegalArgumentException("pedimova.monitoring.programs needs the address of every program");
		}
	}

}
