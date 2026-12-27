package br.com.pedimova.gateway;

import java.net.SocketTimeoutException;
import java.net.http.HttpConnectTimeoutException;
import java.net.http.HttpTimeoutException;

import org.apache.commons.logging.Log;
import org.apache.commons.logging.LogFactory;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.servlet.function.ServerResponse;

/**
 * Why a service gave no answer, told to the caller as an RFC 9457 problem. The log names
 * the service and the kind of failure, and nothing of the request: the search of a list
 * of customers may be a document.
 */
enum ServiceFailure {

	/**
	 * The service is not there: nothing was done.
	 */
	UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "The service of this route is not available"),

	/**
	 * The service took the call and did not answer in time: a change may have been done.
	 */
	TIMEOUT(HttpStatus.GATEWAY_TIMEOUT, "The service of this route took too long to answer");

	private static final Log log = LogFactory.getLog(ServiceFailure.class);

	private final HttpStatus status;

	private final String detail;

	ServiceFailure(HttpStatus status, String detail) {
		this.status = status;
		this.detail = detail;
	}

	static ServiceFailure of(ResourceAccessException failure) {
		Throwable cause = failure.getCause();
		boolean late = (cause instanceof HttpTimeoutException && !(cause instanceof HttpConnectTimeoutException))
				|| cause instanceof SocketTimeoutException;
		return late ? TIMEOUT : UNAVAILABLE;
	}

	ServerResponse answer(String service) {
		log.warn("The service " + service + " gave no answer: " + this);
		return ServerResponse.status(this.status)
			.contentType(MediaType.APPLICATION_PROBLEM_JSON)
			.body(ProblemDetail.forStatusAndDetail(this.status, this.detail));
	}

}
