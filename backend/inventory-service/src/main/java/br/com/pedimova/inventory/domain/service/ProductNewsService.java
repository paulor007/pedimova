package br.com.pedimova.inventory.domain.service;

import java.util.UUID;

import br.com.pedimova.inventory.domain.model.ProductCopy;
import br.com.pedimova.inventory.domain.repository.ProcessedEvents;
import br.com.pedimova.inventory.domain.repository.ProductCopies;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Keeps the copy of the products up to date with the news of the masterdata service. The
 * news may come more than once and out of order, and the copy ends the same (RN14, RN24).
 */
@Service
@Transactional
public class ProductNewsService {

	static final String CONSUMER = "inventory.products";

	private final ProcessedEvents processedEvents;

	private final ProductCopies productCopies;

	ProductNewsService(ProcessedEvents processedEvents, ProductCopies productCopies) {
		this.processedEvents = processedEvents;
		this.productCopies = productCopies;
	}

	public void saved(UUID eventId, ProductCopy product) {
		if (this.processedEvents.add(CONSUMER, eventId)) {
			this.productCopies.save(product);
		}
	}

	public void deleted(UUID eventId, ProductCopy product) {
		if (this.processedEvents.add(CONSUMER, eventId)) {
			this.productCopies.delete(product);
		}
	}

}
