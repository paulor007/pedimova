package br.com.pedimova.masterdata.core.data;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

/**
 * The paging rule of every list: 20 rows a page, pages counted from 1, and a page outside
 * the list read as the nearest one, as the screens expect.
 */
public final class Paging {

	/** Rows on each page of every list. */
	public static final int ROWS_PER_PAGE = 20;

	private Paging() {
	}

	/**
	 * The request for the page asked for, kept between the first and the last page of a
	 * list with this total of rows.
	 */
	public static PageRequest request(int requestedPage, long total, Sort order) {
		int pageCount = (int) Math.max(1, Math.ceilDiv(total, ROWS_PER_PAGE));
		int page = Math.clamp(requestedPage, 1, pageCount);
		return PageRequest.of(page - 1, ROWS_PER_PAGE, order);
	}

}
