package br.com.pedimova.ops.domain.model;

import java.util.List;

/**
 * One page of the trail.
 *
 * @param page from 1
 * @param total how many events there are in all the pages
 */
public record TrailPage(List<TrailEntry> entries, int page, long total) {

	public TrailPage {
		entries = List.copyOf(entries);
	}

}
