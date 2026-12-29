package br.com.pedimova.provider;

import java.time.Duration;
import java.util.List;

import io.micrometer.common.KeyValue;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.stereotype.Component;
import org.springframework.web.filter.ServerHttpObservationFilter;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * Makes the provider fail for the charges of a session of the lab, and for no other
 * (RN27). Only what the payment service asks for a charge fails: the card is still
 * exchanged for a token, and the person who plays the customer still pays.
 */
@Component
class LabFaultInterceptor implements HandlerInterceptor {

	/** The attribute that tells the charge to refuse whatever card comes. */
	static final String REFUSE_CARDS = "br.com.pedimova.provider.refuseCards";

	/** What marks a call that failed on purpose in its trace. */
	static final String TAG = "lab.fault";

	// More than the payment service waits, which is three seconds.
	static final Duration DELAY = Duration.ofSeconds(5);

	private final LabFaults labFaults;

	LabFaultInterceptor(LabFaults labFaults) {
		this.labFaults = labFaults;
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
			throws InterruptedException {
		List<String> faults = this.labFaults.now();
		if (faults.contains(LabFaults.DOWN)) {
			mark(request, LabFaults.DOWN);
			response.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
			return false;
		}
		if (faults.contains(LabFaults.SLOW)) {
			mark(request, LabFaults.SLOW);
			// It still does what was asked, as a slow provider does: who gave up waiting
			// asks again, by the same reference, and finds it done.
			Thread.sleep(DELAY);
		}
		if (faults.contains(LabFaults.CARDS_REFUSED)) {
			request.setAttribute(REFUSE_CARDS, true);
		}
		return true;
	}

	private static void mark(HttpServletRequest request, String fault) {
		ServerHttpObservationFilter.findObservationContext(request)
			.ifPresent((context) -> context.addLowCardinalityKeyValue(KeyValue.of(TAG, fault)));
	}

}
