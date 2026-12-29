package br.com.pedimova.order.api.assembler;

import java.util.OptionalLong;

import br.com.pedimova.order.api.model.CustomerOrdersModel;
import br.com.pedimova.order.api.model.OrderCustomerModel;
import br.com.pedimova.order.api.model.OrderIndicatorsModel;
import br.com.pedimova.order.api.model.OrderIndicatorsModel.StatusCountModel;
import br.com.pedimova.order.api.model.OrderModel;
import br.com.pedimova.order.api.model.OrderModel.OrderChangeModel;
import br.com.pedimova.order.api.model.OrderModel.OrderItemModel;
import br.com.pedimova.order.api.model.OrderModel.OrderRefundModel;
import br.com.pedimova.order.api.model.OrderSummaryModel;
import br.com.pedimova.order.domain.model.CustomerOrders;
import br.com.pedimova.order.domain.model.Order;
import br.com.pedimova.order.domain.model.OrderChange;
import br.com.pedimova.order.domain.model.OrderIndicators;
import br.com.pedimova.order.domain.model.OrderItem;
import br.com.pedimova.order.domain.model.Refund;

import org.springframework.stereotype.Component;

/**
 * Turns an order into what the screens receive: a line of the list, or all of it.
 */
@Component
public class OrderModelAssembler {

	public OrderSummaryModel toSummary(Order order) {
		return new OrderSummaryModel(order.getId(), order.getNumber(), order.getCreatedAt(), customerOf(order),
				order.getItemCount(), order.getTotalCents(), order.getPaymentMethod(), order.getStatus(),
				order.getLabSession());
	}

	public OrderModel toModel(Order order) {
		return new OrderModel(order.getId(), order.getNumber(), order.getCreatedAt(), order.getUpdatedAt(),
				customerOf(order), order.getItems().stream().map(OrderModelAssembler::toModel).toList(),
				order.getItemCount(), order.getTotalCents(), order.getPaymentMethod(), order.getStatus(),
				order.getCancellationReason(), order.getHistory().stream().map(OrderModelAssembler::toModel).toList(),
				order.getTrackingCode(), toModel(order.getRefund()), order.getLabSession());
	}

	public OrderIndicatorsModel toModel(OrderIndicators indicators) {
		OptionalLong averageTicket = indicators.averageTicketCents();
		return new OrderIndicatorsModel(indicators.createdOrders(), indicators.paidOrders(), indicators.paidCents(),
				averageTicket.isPresent() ? averageTicket.getAsLong() : null,
				indicators.byStatus()
					.stream()
					.map((total) -> new StatusCountModel(total.status(), total.orders()))
					.toList());
	}

	public CustomerOrdersModel toModel(CustomerOrders customer) {
		return new CustomerOrdersModel(customer.customerId(), customer.orders());
	}

	private static OrderCustomerModel customerOf(Order order) {
		return new OrderCustomerModel(order.getCustomerId(), order.getCustomerName());
	}

	private static OrderItemModel toModel(OrderItem item) {
		return new OrderItemModel(item.getProductId(), item.getSku(), item.getProductName(), item.getQuantity(),
				item.getUnitPriceCents());
	}

	private static OrderRefundModel toModel(Refund refund) {
		return (refund != null) ? new OrderRefundModel(refund.at(), refund.amountCents(), refund.late()) : null;
	}

	private static OrderChangeModel toModel(OrderChange change) {
		return new OrderChangeModel(change.getStatus(), change.getOccurredAt(), change.getAccountName(),
				change.getAccountProfile(), change.getArea(), change.getNote());
	}

}
