package br.com.pedimova.ops.api.model;

import java.util.List;

import br.com.pedimova.ops.core.data.Paging;

/**
 * One page of a list, in the shape the screens use (Page in the frontend): pages counted
 * from 1 and the positions of the first and last rows shown.
 *
 * @param <T> the type of each item
 */
public record PageModel<T>(List<T> items, int page, int pageCount, long first, long last, long total) {

	/** The model of a page read from the database, its items already converted. */
	public static <T> PageModel<T> of(List<T> items, int page, long total) {
		long offset = (page - 1L) * Paging.ROWS_PER_PAGE;
		return new PageModel<>(items, page, Paging.pageCount(total), (total == 0) ? 0 : offset + 1,
				offset + items.size(), total);
	}

}
