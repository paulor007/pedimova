package br.com.pedimova.ops.api.model;

import java.time.Instant;

import br.com.pedimova.ops.domain.model.Lab;

/**
 * The lab (T16), as the browser that asks sees it.
 *
 * @param session its own; null without one, or when it is over
 * @param inUse how many sessions are open, of everybody
 * @param places how many there may be at once (RN31)
 * @param nextPlaceAt when a place opens, if nobody uses that session again; null while
 * there is one
 */
public record LabModel(LabSessionModel session, int inUse, int places, Instant nextPlaceAt) {

	public static LabModel of(Lab lab) {
		return new LabModel((lab.session() != null) ? LabSessionModel.of(lab.session()) : null, lab.inUse(),
				lab.places(), lab.nextPlaceAt());
	}

}
