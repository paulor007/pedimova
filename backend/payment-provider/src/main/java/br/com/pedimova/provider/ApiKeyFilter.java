package br.com.pedimova.provider;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Only who has the key may charge, cancel, refund or simulate. The exceptions are the
 * exchange of a card for a token, which the browser of the person makes, and the health
 * check.
 */
@Component
class ApiKeyFilter extends OncePerRequestFilter {

	private final byte[] expected;

	ApiKeyFilter(ProviderProperties properties) {
		this.expected = ("Bearer " + properties.apiKey()).getBytes(StandardCharsets.UTF_8);
	}

	@Override
	protected boolean shouldNotFilter(HttpServletRequest request) {
		String path = request.getRequestURI();
		return (HttpMethod.POST.matches(request.getMethod()) && CardTokenController.PATH.equals(path))
				|| (HttpMethod.GET.matches(request.getMethod()) && path.startsWith("/actuator/health"));
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		String sent = request.getHeader(HttpHeaders.AUTHORIZATION);
		// In the same time for any key, right or wrong.
		if (sent != null && MessageDigest.isEqual(this.expected, sent.getBytes(StandardCharsets.UTF_8))) {
			chain.doFilter(request, response);
			return;
		}
		response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
	}

}
