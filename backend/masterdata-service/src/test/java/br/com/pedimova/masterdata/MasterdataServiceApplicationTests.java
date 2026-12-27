package br.com.pedimova.masterdata;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.health.actuate.endpoint.HealthEndpointGroups;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/*
 * The whole application starts, as it does in production, but the requests
 * go through MockMvc instead of a network port: no port to clash with, and
 * the same answers a real client would get. It starts with a database of
 * its own, from PostgresTestConfiguration.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ PostgresTestConfiguration.class, SecurityTestConfiguration.class })
class MasterdataServiceApplicationTests {

	@Autowired
	private MockMvcTester mvc;

	// The health check is what Docker Compose and the gateway will ask
	// before sending anything to the service. With a database, UP also
	// means that the database answers.
	@Test
	void answersThatItIsUp() {
		assertThat(mvc.get().uri("/actuator/health")).hasStatusOk()
			.bodyJson()
			.extractingPath("$.status")
			.isEqualTo("UP");
	}

	// The description of the API that springdoc builds from the controllers;
	// the frontend will take the types of its calls from it.
	// Compose sends calls to the gateway only once the service is ready, and it
	// is not while the database is out of reach.
	@Test
	void isReadyOnlyWithItsDatabase(@Autowired HealthEndpointGroups groups) {
		assertThat(groups.get("readiness").isMember("db")).isTrue();
		assertThat(mvc.get().uri("/actuator/health/readiness")).hasStatusOk();
	}

	@Test
	void answersOnlyThisMachineUnlessToldOtherwise(@Value("${server.address}") String address) {
		assertThat(address).isEqualTo("127.0.0.1");
	}

	@Test
	void describesTheProductRoutes() {
		assertThat(mvc.get().uri("/v3/api-docs")).hasStatusOk()
			.bodyJson()
			.extractingPath("$.paths")
			.asMap()
			.containsKeys("/products", "/products/{id}");
	}

	@Test
	void describesTheCustomerRoutes() {
		assertThat(mvc.get().uri("/v3/api-docs")).hasStatusOk()
			.bodyJson()
			.extractingPath("$.paths")
			.asMap()
			.containsKeys("/customers", "/customers/{id}");
	}

	@Test
	void describesTheCreationOfACustomerAsCreated() {
		assertThat(mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/customers'].post.responses")
			.asMap()
			.containsKey("201")
			.doesNotContainKey("200");
	}

	// The situation of a customer, as that of a product: both routes answer
	// 204 with no body, and so does the one that deletes the customer itself.
	@Test
	void describesTheSituationOfACustomer() {
		assertThat(mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/customers/{id}/active']")
			.asMap()
			.containsOnlyKeys("put", "delete");
		assertThat(mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/customers/{id}/active'].delete.responses")
			.asMap()
			.containsKey("204")
			.doesNotContainKey("200");
		assertThat(mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/customers/{id}'].delete.responses")
			.asMap()
			.containsKey("204")
			.doesNotContainKey("200");
	}

	// The edit screen has to send the version it read: the description says
	// that the change of a customer needs If-Match.
	@Test
	void describesIfMatchAsRequiredToChangeACustomer() {
		assertThat(mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/customers/{id}'].put.parameters[?(@.name == 'If-Match')].required")
			.asArray()
			.containsExactly(true);
	}

	// The frontend reads the status of each call from the description: the
	// creation has to say 201, the status the route answers.
	@Test
	void describesTheCreationOfAProductAsCreated() {
		assertThat(mvc.get().uri("/v3/api-docs")).bodyJson()
			.extractingPath("$.paths['/products'].post.responses")
			.asMap()
			.containsKey("201")
			.doesNotContainKey("200");
	}

}
