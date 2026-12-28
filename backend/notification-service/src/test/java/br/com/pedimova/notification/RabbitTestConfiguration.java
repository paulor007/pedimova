package br.com.pedimova.notification;

import org.testcontainers.rabbitmq.RabbitMQContainer;
import org.testcontainers.utility.DockerImageName;
import org.testcontainers.utility.MountableFile;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;

/*
 * A RabbitMQ of its own for the tests about events, with the image, the queues and the
 * accounts of compose.yaml: the service enters with the account it has there, and may do
 * only what that account may.
 */
@TestConfiguration(proxyBeanMethods = false)
public class RabbitTestConfiguration {

	@Bean
	RabbitMQContainer rabbit() {
		return new RabbitMQContainer(DockerImageName.parse("rabbitmq:4.4.2"))
			.withCopyFileToContainer(MountableFile.forHostPath("../../rabbitmq/definitions.json", 0644),
					"/etc/rabbitmq/definitions.json")
			.withCopyFileToContainer(MountableFile.forHostPath("../../rabbitmq/rabbitmq.conf", 0644),
					"/etc/rabbitmq/conf.d/20-pedimova.conf");
	}

	@Bean
	DynamicPropertyRegistrar addressOfRabbit(RabbitMQContainer rabbit) {
		return (registry) -> {
			registry.add("spring.rabbitmq.host", rabbit::getHost);
			registry.add("spring.rabbitmq.port", rabbit::getAmqpPort);
		};
	}

}
