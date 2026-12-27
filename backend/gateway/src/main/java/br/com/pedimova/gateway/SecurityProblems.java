package br.com.pedimova.gateway;

import java.io.IOException;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.apache.commons.logging.Log;
import org.apache.commons.logging.LogFactory;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.authentication.AuthenticationFailureHandler;

/**
 * The refusals of the gateway, as RFC 9457 problems, in the words the services use for
 * the same: 401 without a valid token, and 503 while a token cannot be checked because
 * the identity provider does not give its keys. Neither they nor the log repeat the
 * token, and they do not say which check failed.
 */
final class SecurityProblems implements AuthenticationEntryPoint, AuthenticationFailureHandler {

	private static final Log log = LogFactory.getLog(SecurityProblems.class);

	private final JsonMapper json;

	SecurityProblems(JsonMapper json) {
		this.json = json;
	}

	@Override
	public void commence(HttpServletRequest request, HttpServletResponse response, AuthenticationException exception)
			throws IOException {
		response.setHeader(HttpHeaders.WWW_AUTHENTICATE,
				(exception instanceof InvalidBearerTokenException) ? "Bearer error=\"invalid_token\"" : "Bearer");
		answer(response, HttpStatus.UNAUTHORIZED,
				"Send a valid access token of the Pedimova identity provider in the Authorization header");
	}

	@Override
	public void onAuthenticationFailure(HttpServletRequest request, HttpServletResponse response,
			AuthenticationException exception) throws IOException {
		if (exception instanceof AuthenticationServiceException) {
			log.warn("An access token could not be checked: " + exception.getMessage());
			answer(response, HttpStatus.SERVICE_UNAVAILABLE,
					"The access token cannot be checked now; try again in a moment");
			return;
		}
		commence(request, response, exception);
	}

	private void answer(HttpServletResponse response, HttpStatus status, String detail) throws IOException {
		response.setStatus(status.value());
		response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
		this.json.writeValue(response.getOutputStream(), ProblemDetail.forStatusAndDetail(status, detail));
	}

}
