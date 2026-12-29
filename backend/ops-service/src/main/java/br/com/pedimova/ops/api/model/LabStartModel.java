package br.com.pedimova.ops.api.model;

import br.com.pedimova.ops.domain.service.LabService;

/**
 * A session of the lab that has just started.
 *
 * @param key the browser keeps it, and sends it in X-Lab-Session; it is not given again
 */
public record LabStartModel(String key, LabSessionModel session) {

	public static LabStartModel of(LabService.Started started) {
		return new LabStartModel(started.key(), LabSessionModel.of(started.session()));
	}

}
