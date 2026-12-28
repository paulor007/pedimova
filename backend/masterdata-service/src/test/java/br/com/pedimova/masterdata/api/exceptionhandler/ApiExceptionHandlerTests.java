package br.com.pedimova.masterdata.api.exceptionhandler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;

import java.util.UUID;

import br.com.pedimova.masterdata.SecurityTestConfiguration;
import br.com.pedimova.masterdata.api.assembler.CustomerInputDisassembler;
import br.com.pedimova.masterdata.api.assembler.CustomerModelAssembler;
import br.com.pedimova.masterdata.api.assembler.CustomerSummaryModelAssembler;
import br.com.pedimova.masterdata.api.assembler.OrderRecordsModelAssembler;
import br.com.pedimova.masterdata.api.assembler.ProductInputDisassembler;
import br.com.pedimova.masterdata.api.assembler.ProductModelAssembler;
import br.com.pedimova.masterdata.api.assembler.ProductSummaryModelAssembler;
import br.com.pedimova.masterdata.domain.service.CustomerService;
import br.com.pedimova.masterdata.domain.service.OrderRecordsService;
import br.com.pedimova.masterdata.domain.service.ProductService;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/*
 * The web layer alone (@WebMvcTest): controllers, this handler and JSON,
 * with no database. The services are stand-ins made by Mockito, and the one
 * of products is told to fail in a way the handler does not know. The
 * requests carry a valid token, so that they reach the controllers; the
 * refusals of the security are tested with the whole service, in
 * core.security.
 */
@WebMvcTest
@Import({ ProductModelAssembler.class, ProductSummaryModelAssembler.class, ProductInputDisassembler.class,
		CustomerModelAssembler.class, CustomerSummaryModelAssembler.class, CustomerInputDisassembler.class,
		OrderRecordsModelAssembler.class, SecurityTestConfiguration.class })
class ApiExceptionHandlerTests {

	@Autowired
	private MockMvcTester mvc;

	@MockitoBean
	private ProductService productService;

	@MockitoBean
	private CustomerService customerService;

	@MockitoBean
	private OrderRecordsService orderRecordsService;

	@Test
	void hidesTheCauseOfAnUnexpectedError() {
		given(this.productService.findOrFail(any())).willThrow(new IllegalStateException("password=secret"));

		assertThat(this.mvc.get().uri("/products/{id}", UUID.randomUUID())).hasStatus(HttpStatus.INTERNAL_SERVER_ERROR)
			.hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
			.bodyJson()
			.extractingPath("$.detail")
			.asString()
			.doesNotContain("secret");
	}

}
