package br.com.pedimova.payment.api.exceptionhandler;

import java.net.URI;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

import br.com.pedimova.payment.domain.exception.AnotherLabSessionException;
import br.com.pedimova.payment.domain.exception.BusinessException;
import br.com.pedimova.payment.domain.exception.ConfirmationNotExpectedException;
import br.com.pedimova.payment.domain.exception.NotFoundException;
import br.com.pedimova.payment.domain.exception.NotWaitingForPaymentException;
import br.com.pedimova.payment.domain.exception.ProviderNotAnsweringException;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Every error of the API, in the format of RFC 9457 (application/problem+json), as the
 * masterdata service answers them. The errors of Spring MVC itself, such as a parameter
 * that does not convert, come from the class it extends; the methods below answer the
 * domain, the unexpected and the fields out of the rules. The refusals of Spring
 * Security, 401, 403 and 503, come here too (SecurityProblems).
 */
@RestControllerAdvice
class ApiExceptionHandler extends ResponseEntityExceptionHandler {

	static final URI NOT_WAITING_FOR_PAYMENT = URI.create("urn:pedimova:problem:not-waiting-for-payment");

	static final URI ANOTHER_LAB_SESSION = URI.create("urn:pedimova:problem:another-lab-session");

	static final URI PROVIDER_UNAVAILABLE = URI.create("urn:pedimova:problem:provider-unavailable");

	@ExceptionHandler(NotFoundException.class)
	ResponseEntity<Object> handleNotFound(NotFoundException ex, WebRequest request) {
		return problem(ex, HttpStatus.NOT_FOUND, ex.getMessage(), request);
	}

	// Paid already, or closed: there is nothing to pay.
	@ExceptionHandler(NotWaitingForPaymentException.class)
	ResponseEntity<Object> handleNotWaitingForPayment(NotWaitingForPaymentException ex, WebRequest request) {
		return problem(ex, HttpStatus.CONFLICT, NOT_WAITING_FOR_PAYMENT, ex.getMessage(), request);
	}

	// Whoever reads the code of a session on an order does not become that visitor.
	@ExceptionHandler(AnotherLabSessionException.class)
	ResponseEntity<Object> handleAnotherLabSession(AnotherLabSessionException ex, WebRequest request) {
		return problem(ex, HttpStatus.FORBIDDEN, ANOTHER_LAB_SESSION, ex.getMessage(), request);
	}

	// The provider sends it again later, when the payment may be waiting for it.
	@ExceptionHandler(ConfirmationNotExpectedException.class)
	ResponseEntity<Object> handleConfirmationNotExpected(ConfirmationNotExpectedException ex, WebRequest request) {
		this.logger.warn(ex.getMessage());
		return problem(ex, HttpStatus.CONFLICT, ex.getMessage(), request);
	}

	// The type tells this 503 from that of the token.
	@ExceptionHandler(ProviderNotAnsweringException.class)
	ResponseEntity<Object> handleProviderNotAnswering(ProviderNotAnsweringException ex, WebRequest request) {
		this.logger.warn(ex.getMessage());
		return problem(ex, HttpStatus.SERVICE_UNAVAILABLE, PROVIDER_UNAVAILABLE,
				"The payment provider does not answer; try again in a moment", request);
	}

	// A rule of the domain without an answer of its own above: the request is
	// understood, but the rule refuses it.
	@ExceptionHandler(BusinessException.class)
	ResponseEntity<Object> handleBusiness(BusinessException ex, WebRequest request) {
		return problem(ex, HttpStatus.UNPROCESSABLE_CONTENT, ex.getMessage(), request);
	}

	// No token, or one that is not valid: a wrong signature, another issuer,
	// another audience, or out of its validity. WWW-Authenticate says which of
	// the two, as RFC 6750 asks; the detail does not say which check failed,
	// nor repeats anything of the token.
	@ExceptionHandler(AuthenticationException.class)
	ResponseEntity<Object> handleUnauthenticated(AuthenticationException ex, WebRequest request) {
		HttpHeaders headers = new HttpHeaders();
		headers.set(HttpHeaders.WWW_AUTHENTICATE,
				(ex instanceof InvalidBearerTokenException) ? "Bearer error=\"invalid_token\"" : "Bearer");
		ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED,
				"Send a valid access token of the Pedimova identity provider in the Authorization header");
		return handleExceptionInternal(ex, body, headers, HttpStatus.UNAUTHORIZED, request);
	}

	// The token could not be checked because the keys of the identity provider
	// could not be read. The request is refused, never let through; trying
	// again once the provider answers works.
	@ExceptionHandler(AuthenticationServiceException.class)
	ResponseEntity<Object> handleTokenNotChecked(AuthenticationServiceException ex, WebRequest request) {
		this.logger.warn("An access token could not be checked: " + ex.getMessage());
		return problem(ex, HttpStatus.SERVICE_UNAVAILABLE,
				"The access token cannot be checked now; try again in a moment", request);
	}

	// A valid token whose profiles do not allow the request, such as an
	// STOCK_CLERK reading a payment.
	@ExceptionHandler(AccessDeniedException.class)
	ResponseEntity<Object> handleForbidden(AccessDeniedException ex, WebRequest request) {
		HttpHeaders headers = new HttpHeaders();
		headers.set(HttpHeaders.WWW_AUTHENTICATE, "Bearer error=\"insufficient_scope\"");
		ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN,
				"The profiles of this account do not allow this request");
		return handleExceptionInternal(ex, body, headers, HttpStatus.FORBIDDEN, request);
	}

	// The cause goes to the log, for developers. The client gets no detail
	// that could reveal how the service works inside.
	@ExceptionHandler(Exception.class)
	ResponseEntity<Object> handleUnexpected(Exception ex, WebRequest request) {
		this.logger.error("Unexpected error", ex);
		return problem(ex, HttpStatus.INTERNAL_SERVER_ERROR, "An unexpected error happened; it was recorded", request);
	}

	// Bean Validation reports every field out of the rules at once, so that a
	// screen can show each message next to its field. Sorted, so that the same
	// request always gets the same answer.
	@Override
	protected ResponseEntity<Object> handleMethodArgumentNotValid(MethodArgumentNotValidException ex,
			HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		List<FieldProblem> errors = ex.getFieldErrors()
			.stream()
			.map((error) -> FieldProblem.of(error.getField(), error.getCode(), error.getDefaultMessage()))
			.sorted(Comparator.comparing(FieldProblem::pointer).thenComparing(FieldProblem::code))
			.toList();
		ProblemDetail body = ex.getBody();
		body.setProperty("errors", errors);
		return handleExceptionInternal(ex, body, headers, status, request);
	}

	// A value that Jackson cannot turn into the field, such as a fraction where a whole
	// number goes, gets a pointer to its field and a rule, like the
	// rules above. The value itself stays out of the answer: the client already
	// has it. A body that is not JSON at all has
	// no field to point at, and keeps the answer without the list.
	@Override
	protected ResponseEntity<Object> handleHttpMessageNotReadable(HttpMessageNotReadableException ex,
			HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		ResponseEntity<Object> response = super.handleHttpMessageNotReadable(ex, headers, status, request);
		Optional<FieldProblem> field = UnreadableValues.problemOf(ex);
		if (field.isPresent() && response != null && response.getBody() instanceof ProblemDetail body) {
			body.setProperty("errors", List.of(field.get()));
		}
		return response;
	}

	private ResponseEntity<Object> problem(Exception ex, HttpStatus status, URI type, String detail,
			WebRequest request) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(status, detail);
		body.setType(type);
		return handleExceptionInternal(ex, body, new HttpHeaders(), status, request);
	}

	private ResponseEntity<Object> problem(Exception ex, HttpStatus status, String detail, WebRequest request) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(status, detail);
		return handleExceptionInternal(ex, body, new HttpHeaders(), status, request);
	}

}
