package br.com.pedimova.ops.domain.model;

import java.time.Instant;

/**
 * The lab, as whoever asks sees it.
 *
 * @param session the one of who asks; null without one, or when it is over
 * @param inUse how many sessions are open, of everybody
 * @param places how many there may be at once (RN31)
 * @param nextPlaceAt when a place opens at the latest known; null while there is one
 */
public record Lab(LabSession session, int inUse, int places, Instant nextPlaceAt) {

}
