package br.com.pedimova.notification.api.controller;

import java.util.List;

import br.com.pedimova.notification.api.model.NotificationModel;
import br.com.pedimova.notification.domain.service.NotificationService;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * What the screen of an order shows of its e-mails (RF25). Nothing is sent from here: an
 * e-mail follows what happens to its order.
 */
@RestController
@RequestMapping("/notifications")
class NotificationController {

	private final NotificationService notificationService;

	NotificationController(NotificationService notificationService) {
		this.notificationService = notificationService;
	}

	// This service hears only of the orders it has something to tell about: one that it
	// does not know has no e-mails yet, and that is no error.
	@GetMapping("/orders/{orderNumber}")
	List<NotificationModel> listOfOrder(@PathVariable long orderNumber) {
		return this.notificationService.findByOrderNumber(orderNumber).stream().map(NotificationModel::of).toList();
	}

}
