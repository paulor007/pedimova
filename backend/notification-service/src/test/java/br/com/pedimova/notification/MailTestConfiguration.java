package br.com.pedimova.notification;

import org.testcontainers.containers.GenericContainer;
import org.testcontainers.utility.DockerImageName;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;

/*
 * A Mailpit of its own for the tests that send e-mails, with the image of compose.yaml:
 * what they check is what a mail program would get.
 */
@TestConfiguration(proxyBeanMethods = false)
public class MailTestConfiguration {

	@Bean
	MailServer mailServer() {
		return new MailServer();
	}

	@Bean
	DynamicPropertyRegistrar addressOfTheMailServer(MailServer mailServer) {
		return (registry) -> {
			registry.add("spring.mail.host", mailServer::getHost);
			registry.add("spring.mail.port", () -> mailServer.getMappedPort(1025));
		};
	}

	public static class MailServer extends GenericContainer<MailServer> {

		MailServer() {
			super(DockerImageName.parse("axllent/mailpit:v1.35.1"));
			withExposedPorts(1025, 8025);
			// Lets a test choose the failures of the server.
			withEnv("MP_ENABLE_CHAOS", "true");
		}

		public String api(String path) {
			return "http://" + getHost() + ":" + getMappedPort(8025) + "/api/v1" + path;
		}

	}

}
