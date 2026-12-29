package br.com.pedimova.ops.api.model;

import java.time.Instant;
import java.util.List;

import br.com.pedimova.ops.domain.model.LabFault;
import br.com.pedimova.ops.domain.model.LabSession;

/**
 * An open session of the lab.
 *
 * @param code what marks its orders, as in lab-7f3kq2m5xw4tb6ha
 * @param endsAt when it ends by itself, if nobody uses it until then
 * @param faults those that are on, and until when
 */
public record LabSessionModel(String code, Instant startedAt, String startedBy, Instant endsAt,
		List<LabFaultModel> faults) {

	public static LabSessionModel of(LabSession session) {
		return new LabSessionModel(session.code(), session.startedAt(), session.startedBy(), session.endsAt(),
				session.faults().stream().map((fault) -> new LabFaultModel(fault.fault(), fault.until())).toList());
	}

	/** A fault that is on. */
	public record LabFaultModel(LabFault fault, Instant until) {

	}

}
