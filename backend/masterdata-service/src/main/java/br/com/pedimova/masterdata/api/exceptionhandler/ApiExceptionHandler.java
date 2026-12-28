package br.com.pedimova.masterdata.api.exceptionhandler;

import java.net.URI;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

import br.com.pedimova.masterdata.core.web.EntityTags;
import br.com.pedimova.masterdata.domain.exception.BusinessException;
import br.com.pedimova.masterdata.domain.exception.NotFoundException;
import br.com.pedimova.masterdata.domain.exception.OutdatedVersionException;
import br.com.pedimova.masterdata.domain.exception.RecordInUseException;
import br.com.pedimova.masterdata.domain.exception.RecordsUnavailableException;
import br.com.pedimova.masterdata.domain.exception.ValueInUseException;

import org.springframework.dao.OptimisticLockingFailureException;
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
 * Every error of the API, in the format of RFC 9457 (application/problem+json). The
 * errors of Spring MVC itself, such as a parameter that does not convert, come from the
 * class it extends; the methods below answer the domain, the unexpected, and the two
 * errors of Spring MVC that need another answer: fields out of the rules, and a change
 * without If-Match. The refusals of Spring Security, 401, 403 and 503, come here too
 * (SecurityProblems).
 */
@RestControllerAdvice
class ApiExceptionHandler extends ResponseEntityExceptionHandler {

	static final URI RECORD_IN_USE = URI.create("urn:pedimova:problem:record-in-use");

	static final URI RECORDS_UNAVAILABLE = URI.create("urn:pedimova:problem:records-unavailable");

	@ExceptionHandler(NotFoundException.class)
	ResponseEntity<Object> handleNotFound(NotFoundException ex, WebRequest request) {
		return problem(ex, HttpStatus.NOT_FOUND, ex.getMessage(), request);
	}

	// A value that must be unique, such as the SKU, is taken. The answer points
	// at the field, in the same shape as the field rules below.
	@ExceptionHandler(ValueInUseException.class)
	ResponseEntity<Object> handleValueInUse(ValueInUseException ex, WebRequest request) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
		body.setProperty("errors", List.of(FieldProblem.of(ex.getField(), "Unique", ex.getMessage())));
		return handleExceptionInternal(ex, body, new HttpHeaders(), HttpStatus.CONFLICT, request);
	}

	// The deletion of a record already used. 409 also answers two changes at
	// the same instant, which reading again solves and this one does not, so
	// the type tells them apart for a client.
	@ExceptionHandler(RecordInUseException.class)
	ResponseEntity<Object> handleRecordInUse(RecordInUseException ex, WebRequest request) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
		body.setType(RECORD_IN_USE);
		return handleExceptionInternal(ex, body, new HttpHeaders(), HttpStatus.CONFLICT, request);
	}

	// The change was made over a version that someone has changed since, so the
	// condition in If-Match failed. Reading the record again shows what changed.
	@ExceptionHandler(OutdatedVersionException.class)
	ResponseEntity<Object> handleOutdatedVersion(OutdatedVersionException ex, WebRequest request) {
		return problem(ex, HttpStatus.PRECONDITION_FAILED, ex.getMessage(), request);
	}

	// Two requests changed the same row at the same moment, and this one came
	// second. Reading the record again and repeating the change is enough.
	@ExceptionHandler(OptimisticLockingFailureException.class)
	ResponseEntity<Object> handleSimultaneousChange(OptimisticLockingFailureException ex, WebRequest request) {
		return problem(ex, HttpStatus.CONFLICT, "Another request changed this record at the same time; read it again",
				request);
	}

	// A new order names records it cannot use. The service of the orders tells its
	// caller which ones, so they go in the answer; nothing was marked as used.
	@ExceptionHandler(RecordsUnavailableException.class)
	ResponseEntity<Object> handleRecordsUnavailable(RecordsUnavailableException ex, WebRequest request) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_CONTENT, ex.getMessage());
		body.setType(RECORDS_UNAVAILABLE);
		body.setProperty("customerAvailable", ex.isCustomerAvailable());
		body.setProperty("unavailableProducts", ex.getUnavailableProducts());
		return handleExceptionInternal(ex, body, new HttpHeaders(), HttpStatus.UNPROCESSABLE_CONTENT, request);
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

	// A valid token whose profiles do not allow the request, such as a
	// STOCK_CLERK reading customers or a FINANCE changing a product.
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

	// A value that Jackson cannot turn into the field, such as kind=ROBOT or a
	// fraction in priceCents, gets a pointer to its field and a rule, like the
	// rules above. The value itself stays out of the answer: it may be personal
	// data, and the client already has it. A body that is not JSON at all has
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

	private ResponseEntity<Object> problem(Exception ex, HttpStatus status, String detail, WebRequest request) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(status, detail);
		return handleExceptionInternal(ex, body, new HttpHeaders(), status, request);
	}

}
