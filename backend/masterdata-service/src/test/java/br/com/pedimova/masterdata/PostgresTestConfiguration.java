package br.com.pedimova.masterdata;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/*
 * A PostgreSQL of its own for the tests, in a container that Testcontainers
 * starts before the application and throws away at the end. The tests never
 * touch the database of compose.yaml, and every run starts from an empty
 * database that Flyway brings up to date.
 *
 * The image is the same as in compose.yaml: when one changes, so does the other.
 */
@TestConfiguration(proxyBeanMethods = false)
public class PostgresTestConfiguration {

    // @ServiceConnection hands the address, user and password of the
    // container to the application, in place of spring.datasource.*.
    @Bean
    @ServiceConnection
    PostgreSQLContainer postgres() {
        return new PostgreSQLContainer(DockerImageName.parse("postgres:18.7"));
    }

}
