package br.com.pedimova.ops.domain.model;

import java.time.Instant;
import java.util.List;

/**
 * A session of the lab that is open.
 *
 * @param code what everybody may see of it, as in lab-7f3kq2m5xw4tb6ha
 * @param startedBy the name of the person
 * @param endsAt when it ends by itself, if nobody uses it until then (RN29)
 * @param faults those that are on
 */
public record LabSession(String code, Instant startedAt, String startedBy, Instant endsAt, List<ActiveFault> faults) {

	/**
	 * A fault that is on.
	 *
	 * @param until when it turns itself off
	 */
	public record ActiveFault(LabFault fault, Instant until) {

	}

}
