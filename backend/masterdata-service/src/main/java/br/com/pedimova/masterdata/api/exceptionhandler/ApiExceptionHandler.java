package br.com.pedimova.masterdata.api.exceptionhandler;

import br.com.pedimova.masterdata.domain.exception.BusinessException;
import br.com.pedimova.masterdata.domain.exception.NotFoundException;

import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Every error of the API, in the format of RFC 9457 (application/problem+json). The
 * errors of Spring MVC itself, such as a parameter that does not convert, come from the
 * class it extends; the methods below answer the domain and the unexpected.
 */
@RestControllerAdvice
class ApiExceptionHandler extends ResponseEntityExceptionHandler {

	@ExceptionHandler(NotFoundException.class)
	ResponseEntity<Object> handleNotFound(NotFoundException ex, WebRequest request) {
		return problem(ex, HttpStatus.NOT_FOUND, ex.getMessage(), request);
	}

	// Two requests changed the same row at the same moment, and this one came
	// second. Reading the record again and repeating the change is enough.
	@ExceptionHandler(OptimisticLockingFailureException.class)
	ResponseEntity<Object> handleSimultaneousChange(OptimisticLockingFailureException ex, WebRequest request) {
		return problem(ex, HttpStatus.CONFLICT, "Another request changed this record at the same time; read it again",
				request);
	}

	// A rule of the domain without an answer of its own above: the request is
	// understood, but the rule refuses it.
	@ExceptionHandler(BusinessException.class)
	ResponseEntity<Object> handleBusiness(BusinessException ex, WebRequest request) {
		return problem(ex, HttpStatus.UNPROCESSABLE_CONTENT, ex.getMessage(), request);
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
