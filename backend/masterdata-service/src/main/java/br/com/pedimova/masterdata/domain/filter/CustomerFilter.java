package br.com.pedimova.masterdata.domain.filter;

/**
 * What the customer list filters by (T07). A filter left null does not filter.
 *
 * @param search part of the name, or of the document typed with or without punctuation
 */
public record CustomerFilter(String search, Boolean active) {

}
