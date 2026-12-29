package br.com.pedimova.payment.infrastructure.messaging;

import java.util.HashMap;
import java.util.Map;

import br.com.pedimova.payment.core.tracing.LabSession;
import io.opentelemetry.api.trace.propagation.W3CTraceContextPropagator;
import io.opentelemetry.context.Context;
import io.opentelemetry.context.Scope;
import io.opentelemetry.context.propagation.TextMapGetter;

import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.TransactionExecution;
import org.springframework.transaction.TransactionExecutionListener;

/**
 * Keeps an event in the trace of the change it tells (ADR 0024). The event waits in the
 * outbox and leaves in another thread, when the request may have ended: its row holds the
 * trace in the meantime. The database writes the row by itself, so each transaction tells
 * it the trace when it starts, in the setting that announce_payment() reads.
 */
@Component
public class OutboxTrace implements TransactionExecutionListener {

	private static final String TRACE_PARENT = "traceparent";

	private static final TextMapGetter<Map<String, String>> FIELDS = new TextMapGetter<>() {

		@Override
		public Iterable<String> keys(Map<String, String> fields) {
			return fields.keySet();
		}

		@Override
		public String get(Map<String, String> fields, String name) {
			return fields.get(name);
		}

	};

	private final JdbcClient jdbcClient;

	OutboxTrace(JdbcClient jdbcClient) {
		this.jdbcClient = jdbcClient;
	}

	@Override
	public void afterBegin(TransactionExecution transaction, Throwable failure) {
		Map<String, String> fields = new HashMap<>();
		W3CTraceContextPropagator.getInstance().inject(Context.current(), fields, Map::put);
		if (failure != null || transaction.isReadOnly() || fields.isEmpty()) {
			return;
		}
		try {
			this.jdbcClient.sql("SELECT set_config('pedimova.trace_parent', ?, true)")
				.param(fields.get(TRACE_PARENT))
				.query(String.class)
				.single();
		}
		catch (DataAccessException ex) {
			// Not from here: an error at this point would leave the transaction open.
			// PostgreSQL refuses whatever comes next in it, and that error goes on.
		}
	}

	/**
	 * Puts what the thread does until the scope is closed in the trace of an event, or of
	 * a payment, and in its session of the lab.
	 * @param traceParent as the row has it; null when it has none
	 * @param labSession the same; null for nearly all
	 */
	public Scope of(String traceParent, String labSession) {
		Map<String, String> fields = (traceParent != null) ? Map.of(TRACE_PARENT, traceParent) : Map.of();
		Context trace = W3CTraceContextPropagator.getInstance().extract(Context.root(), fields, FIELDS);
		return LabSession.in(trace, labSession).makeCurrent();
	}

}
