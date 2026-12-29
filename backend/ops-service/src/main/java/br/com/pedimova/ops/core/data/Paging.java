package br.com.pedimova.ops.core.data;

/**
 * The paging rule of every list: 20 rows a page, pages counted from 1, and a page outside
 * the list read as the nearest one, as the screens expect.
 */
public final class Paging {

	/** Rows on each page of every list. */
	public static final int ROWS_PER_PAGE = 20;

	private Paging() {
	}

	/** How many pages a list with this total of rows has; an empty one still has one. */
	public static int pageCount(long total) {
		return (int) Math.max(1, Math.ceilDiv(total, ROWS_PER_PAGE));
	}

	/** The page asked for, kept between the first and the last one. */
	public static int page(int requestedPage, long total) {
		return Math.clamp(requestedPage, 1, pageCount(total));
	}

}
