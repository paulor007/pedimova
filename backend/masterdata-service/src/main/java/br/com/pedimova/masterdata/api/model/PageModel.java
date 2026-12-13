package br.com.pedimova.masterdata.api.model;

import java.util.List;

import org.springframework.data.domain.Page;

/**
 * One page of a list, in the shape the screens use (Page in the frontend): pages counted
 * from 1 and the positions of the first and last rows shown.
 *
 * @param <T> the type of each item
 */
public record PageModel<T>(List<T> items, int page, int pageCount, long first, long last, long total) {

	/** The model of a page read from the database, its items already converted. */
	public static <T> PageModel<T> of(Page<T> page) {
		long offset = (long) page.getNumber() * page.getSize();
		long total = page.getTotalElements();
		long first = (total == 0) ? 0 : offset + 1;
		// An empty list still has one page, with nothing in it.
		int pageCount = Math.max(1, page.getTotalPages());
		return new PageModel<>(page.getContent(), page.getNumber() + 1, pageCount, first,
				offset + page.getNumberOfElements(), total);
	}

}
