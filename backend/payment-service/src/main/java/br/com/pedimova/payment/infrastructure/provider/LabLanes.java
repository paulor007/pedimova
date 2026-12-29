package br.com.pedimova.payment.infrastructure.provider;

import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import br.com.pedimova.payment.domain.service.ProviderCallService;
import jakarta.annotation.PreDestroy;

import org.springframework.stereotype.Component;

/**
 * Makes the calls of the lab, each session in a lane of its own (RN28, ADR 0035). A
 * session that makes the provider slow holds its own calls back; those of the shop, and
 * those of the other sessions, never wait behind them.
 */
@Component
class LabLanes {

	/**
	 * Twice the sessions that may be open at once: those that ended may still have
	 * something to finish.
	 */
	static final int MOST = 10;

	private final ProviderCallService providerCallService;

	private final ProviderCalls providerCalls;

	private final Set<String> busy = ConcurrentHashMap.newKeySet();

	private final ExecutorService lanes = Executors.newVirtualThreadPerTaskExecutor();

	LabLanes(ProviderCallService providerCallService, ProviderCalls providerCalls) {
		this.providerCallService = providerCallService;
		this.providerCalls = providerCalls;
	}

	/** Starts the lanes that have calls to make, and does not wait for them. */
	void start() {
		for (String session : this.providerCallService.labSessionsWaiting(MOST)) {
			if (this.busy.size() < MOST && this.busy.add(session)) {
				this.lanes.execute(() -> {
					try {
						this.providerCalls.makeWaiting(session);
					}
					finally {
						this.busy.remove(session);
					}
				});
			}
		}
	}

	// The calls on their way end by themselves, in the few seconds of their limit.
	@PreDestroy
	void stop() {
		this.lanes.close();
	}

}
