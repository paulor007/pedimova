package br.com.pedimova.notification.core.security;

import java.io.IOException;

import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AuthenticationServiceException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.authentication.AuthenticationFailureHandler;
import org.springframework.web.servlet.HandlerExceptionResolver;
import org.springframework.web.servlet.ModelAndView;

/**
 * Answers the refusals of Spring Security the way the API answers every error: through
 * the exception handlers of the web layer, as RFC 9457 problems. A request without a
 * valid token gets 401, a profile without the permission 403, and a token that cannot be
 * checked because the identity provider does not answer 503. None of them reaches a
 * controller.
 */
final class SecurityProblems implements AuthenticationEntryPoint, AccessDeniedHandler, AuthenticationFailureHandler {

	private final HandlerExceptionResolver resolver;

	SecurityProblems(HandlerExceptionResolver resolver) {
		this.resolver = resolver;
	}

	@Override
	public void commence(HttpServletRequest request, HttpServletResponse response,
			AuthenticationException authException) throws IOException {
		answer(request, response, authException, HttpStatus.UNAUTHORIZED);
	}

	@Override
	public void onAuthenticationFailure(HttpServletRequest request, HttpServletResponse response,
			AuthenticationException exception) throws IOException, ServletException {
		HttpStatus status = (exception instanceof AuthenticationServiceException) ? HttpStatus.SERVICE_UNAVAILABLE
				: HttpStatus.UNAUTHORIZED;
		answer(request, response, exception, status);
	}

	@Override
	public void handle(HttpServletRequest request, HttpServletResponse response,
			AccessDeniedException accessDeniedException) throws IOException {
		answer(request, response, accessDeniedException, HttpStatus.FORBIDDEN);
	}

	private void answer(HttpServletRequest request, HttpServletResponse response, Exception exception,
			HttpStatus fallback) throws IOException {
		ModelAndView handled = this.resolver.resolveException(request, response, null, exception);
		if (handled == null && !response.isCommitted()) {
			response.sendError(fallback.value());
		}
	}

}
