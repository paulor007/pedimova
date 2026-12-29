package br.com.pedimova.ops.api.exceptionhandler;

import java.net.URI;

import br.com.pedimova.ops.domain.exception.AnotherLabSessionException;
import br.com.pedimova.ops.domain.exception.BrokerUnavailableException;
import br.com.pedimova.ops.domain.exception.LabFullException;
import br.com.pedimova.ops.domain.exception.LabSessionNotOpenException;
import br.com.pedimova.ops.domain.exception.NotFoundException;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Every error of the API, in the format of RFC 9457 (application/problem+json), as the
 * other services answer them. The errors of Spring MVC itself, such as a parameter that
 * does not convert, come from the class it extends. The refusals of Spring Security, 401,
 * 403 and 503, come here too (SecurityProblems).
 */
@RestControllerAdvice
class ApiExceptionHandler extends ResponseEntityExceptionHandler {

	static final URI BROKER_UNAVAILABLE = URI.create("urn:pedimova:problem:broker-unavailable");

	static final URI LAB_FULL = URI.create("urn:pedimova:problem:lab-full");

	static final URI LAB_SESSION_NOT_OPEN = URI.create("urn:pedimova:problem:lab-session-not-open");

	static final URI ANOTHER_LAB_SESSION = URI.create("urn:pedimova:problem:another-lab-session");

	@ExceptionHandler(NotFoundException.class)
	ResponseEntity<Object> handleNotFound(NotFoundException ex, WebRequest request) {
		return problem(ex, HttpStatus.NOT_FOUND, ex.getMessage(), request);
	}

	// The trail is still read; only the dead letters are out of reach. The type tells
	// this 503 from the one of the access token.
	@ExceptionHandler(BrokerUnavailableException.class)
	ResponseEntity<Object> handleBrokerUnavailable(BrokerUnavailableException ex, WebRequest request) {
		this.logger.warn("RabbitMQ does not answer: " + ex.getCause());
		ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, ex.getMessage());
		body.setType(BROKER_UNAVAILABLE);
		return handleExceptionInternal(ex, body, new HttpHeaders(), HttpStatus.SERVICE_UNAVAILABLE, request);
	}

	// Whoever waits for a place knows when to try again.
	@ExceptionHandler(LabFullException.class)
	ResponseEntity<Object> handleLabFull(LabFullException ex, WebRequest request) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
		body.setType(LAB_FULL);
		body.setProperty("nextPlaceAt", ex.getNextPlaceAt());
		return handleExceptionInternal(ex, body, new HttpHeaders(), HttpStatus.CONFLICT, request);
	}

	@ExceptionHandler(LabSessionNotOpenException.class)
	ResponseEntity<Object> handleLabSessionNotOpen(LabSessionNotOpenException ex, WebRequest request) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
		body.setType(LAB_SESSION_NOT_OPEN);
		return handleExceptionInternal(ex, body, new HttpHeaders(), HttpStatus.CONFLICT, request);
	}

	// The profile allows it; the session is another. The type tells this 403 from the
	// one below.
	@ExceptionHandler(AnotherLabSessionException.class)
	ResponseEntity<Object> handleAnotherLabSession(AnotherLabSessionException ex, WebRequest request) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, ex.getMessage());
		body.setType(ANOTHER_LAB_SESSION);
		return handleExceptionInternal(ex, body, new HttpHeaders(), HttpStatus.FORBIDDEN, request);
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

	// A valid token whose profiles do not allow the request.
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

	private ResponseEntity<Object> problem(Exception ex, HttpStatus status, String detail, WebRequest request) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(status, detail);
		return handleExceptionInternal(ex, body, new HttpHeaders(), status, request);
	}

}
