package br.com.pedimova.payment.api.controller;

import java.util.Objects;
import java.util.UUID;

import br.com.pedimova.payment.domain.model.PaymentConfirmation.Result;
import br.com.pedimova.payment.domain.service.ConfirmationService;
import io.opentelemetry.api.trace.Span;
import io.swagger.v3.oas.annotations.Hidden;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/**
 * Where the provider says that a PIX was paid (RF20). It has no account in Pedimova: what
 * proves whose the message is, is the signature. Anything but a 2xx makes the provider
 * send it again later. Out of the description of the API, which is for the screens.
 */
@Hidden
@RestController
class ProviderWebhookController {

	private static final Logger logger = LoggerFactory.getLogger(ProviderWebhookController.class);

	private final ProviderSignature providerSignature;

	private final ConfirmationService confirmationService;

	private final JsonMapper jsonMapper;

	ProviderWebhookController(ProviderSignature providerSignature, ConfirmationService confirmationService,
			JsonMapper jsonMapper) {
		this.providerSignature = providerSignature;
		this.confirmationService = confirmationService;
		this.jsonMapper = jsonMapper;
	}

	// The body comes as it was sent, byte by byte: that is what was signed.
	@PostMapping("/webhooks/provider")
	ResponseEntity<Void> receive(@RequestHeader(name = "webhook-id", required = false) String id,
			@RequestHeader(name = "webhook-timestamp", required = false) String timestamp,
			@RequestHeader(name = "webhook-signature", required = false) String signatures, @RequestBody byte[] body) {
		if (!this.providerSignature.isOf(id, timestamp, body, signatures)) {
			logger.warn("A confirmation without the signature of the provider was refused");
			return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
		}
		Confirmation confirmation;
		try {
			confirmation = this.jsonMapper.readValue(body, Confirmation.class);
		}
		catch (JacksonException ex) {
			logger.error("The provider confirmed something this service does not know: {}",
					ex.getClass().getSimpleName());
			return ResponseEntity.badRequest().build();
		}
		long orderNumber = this.confirmationService.confirm(confirmation.reference(), confirmation.transactionId(),
				confirmation.result());
		Span.current().setAttribute("pedimova.order.number", orderNumber);
		return ResponseEntity.noContent().build();
	}

	/**
	 * What the provider sends.
	 *
	 * @param reference the id of the payment
	 */
	record Confirmation(UUID reference, String transactionId, Result result) {

		Confirmation {
			Objects.requireNonNull(reference, "reference");
			Objects.requireNonNull(transactionId, "transactionId");
			Objects.requireNonNull(result, "result");
		}

	}

}
