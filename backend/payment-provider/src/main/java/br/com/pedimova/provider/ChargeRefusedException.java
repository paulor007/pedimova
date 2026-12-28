package br.com.pedimova.provider;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

/**
 * What was asked does not fit the charge. The message says why, for developers.
 */
class ChargeRefusedException extends ErrorResponseException {

	ChargeRefusedException(HttpStatus status, String detail) {
		super(status, ProblemDetail.forStatusAndDetail(status, detail), null);
	}

}
