package br.com.pedimova.order.api.exceptionhandler;

import java.net.URI;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

import br.com.pedimova.order.core.web.EntityTags;
import br.com.pedimova.order.domain.exception.BusinessException;
import br.com.pedimova.order.domain.exception.CancellationNotAllowedException;
import br.com.pedimova.order.domain.exception.CustomerUnavailableException;
import br.com.pedimova.order.domain.exception.IdempotencyKeyReusedException;
import br.com.pedimova.order.domain.exception.NotFoundException;
import br.com.pedimova.order.domain.exception.OutdatedVersionException;
import br.com.pedimova.order.domain.exception.ProductsUnavailableException;
import br.com.pedimova.order.domain.exception.RecordsNotTakenException;
import br.com.pedimova.order.domain.exception.TransitionNotAllowedException;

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
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.ServletRequestBindingException;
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

	static final URI CUSTOMER_UNAVAILABLE = URI.create("urn:pedimova:problem:customer-unavailable");

	static final URI PRODUCTS_UNAVAILABLE = URI.create("urn:pedimova:problem:products-unavailable");

	static final URI IDEMPOTENCY_KEY_REUSED = URI.create("urn:pedimova:problem:idempotency-key-reused");

	static final URI TRANSITION_NOT_ALLOWED = URI.create("urn:pedimova:problem:transition-not-allowed");

	static final URI CANCELLATION_NOT_ALLOWED = URI.create("urn:pedimova:problem:cancellation-not-allowed");

	static final URI MASTERDATA_UNAVAILABLE = URI.create("urn:pedimova:problem:masterdata-unavailable");

	@ExceptionHandler(NotFoundException.class)
	ResponseEntity<Object> handleNotFound(NotFoundException ex, WebRequest request) {
		return problem(ex, HttpStatus.NOT_FOUND, ex.getMessage(), request);
	}

	// The order went on after it was read (RN23). Reading it again shows its new
	// status, and the change can be decided over that.
	@ExceptionHandler(OutdatedVersionException.class)
	ResponseEntity<Object> handleOutdatedVersion(OutdatedVersionException ex, WebRequest request) {
		return problem(ex, HttpStatus.PRECONDITION_FAILED, ex.getMessage(), request);
	}

	// The status of the order does not allow the change (RN15, RN16), and reading
	// it again would not help.
	@ExceptionHandler(TransitionNotAllowedException.class)
	ResponseEntity<Object> handleTransitionNotAllowed(TransitionNotAllowedException ex, WebRequest request) {
		return problem(ex, HttpStatus.CONFLICT, TRANSITION_NOT_ALLOWED, ex.getMessage(), request);
	}

	// The route is open to the profile, and this order is not: whether it is paid
	// decides who cancels it (RF02).
	@ExceptionHandler(CancellationNotAllowedException.class)
	ResponseEntity<Object> handleCancellationNotAllowed(CancellationNotAllowedException ex, WebRequest request) {
		return problem(ex, HttpStatus.FORBIDDEN, CANCELLATION_NOT_ALLOWED, ex.getMessage(), request);
	}

	// The key made an order, and not this one: the client changed the values
	// after an answer that never came, and has to know the first one is there.
	@ExceptionHandler(IdempotencyKeyReusedException.class)
	ResponseEntity<Object> handleIdempotencyKeyReused(IdempotencyKeyReusedException ex, WebRequest request) {
		return problem(ex, HttpStatus.UNPROCESSABLE_CONTENT, IDEMPOTENCY_KEY_REUSED, ex.getMessage(), request);
	}

	// The type tells this 422 from the one below: here the person has to choose
	// another customer (RN01).
	@ExceptionHandler(CustomerUnavailableException.class)
	ResponseEntity<Object> handleCustomerUnavailable(CustomerUnavailableException ex, WebRequest request) {
		return problem(ex, HttpStatus.UNPROCESSABLE_CONTENT, CUSTOMER_UNAVAILABLE, ex.getMessage(), request);
	}

	// Which products the order cannot have (RN02), so that the screen shows them.
	@ExceptionHandler(ProductsUnavailableException.class)
	ResponseEntity<Object> handleProductsUnavailable(ProductsUnavailableException ex, WebRequest request) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_CONTENT, ex.getMessage());
		body.setType(PRODUCTS_UNAVAILABLE);
		body.setProperty("productIds", ex.getProductIds());
		return handleExceptionInternal(ex, body, new HttpHeaders(), HttpStatus.UNPROCESSABLE_CONTENT, request);
	}

	// The masterdata service did not confirm the customer and the products (RN17).
	// The type tells this 503 from the others: here it is certain that nothing was
	// written.
	@ExceptionHandler(RecordsNotTakenException.class)
	ResponseEntity<Object> handleRecordsNotTaken(RecordsNotTakenException ex, WebRequest request) {
		return problem(ex, HttpStatus.SERVICE_UNAVAILABLE, MASTERDATA_UNAVAILABLE, ex.getMessage(), request);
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
	// STOCK_CLERK creating an order.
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

	// A value that Jackson cannot turn into the field, such as paymentMethod=GIFT or a
	// fraction in quantity, gets a pointer to its field and a rule, like the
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

	// A change without If-Match could erase another one unseen. 428 says that
	// the request has to be conditional, which a plain 400 would not.
	@Override
	protected ResponseEntity<Object> handleServletRequestBindingException(ServletRequestBindingException ex,
			HttpHeaders headers, HttpStatusCode status, WebRequest request) {
		if (ex instanceof MissingRequestHeaderException missing
				&& HttpHeaders.IF_MATCH.equalsIgnoreCase(missing.getHeaderName())) {
			return problem(ex, HttpStatus.PRECONDITION_REQUIRED, EntityTags.VERSION_REQUIRED, request);
		}
		return super.handleServletRequestBindingException(ex, headers, status, request);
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
