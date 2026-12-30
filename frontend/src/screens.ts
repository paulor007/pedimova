/*
 * The screens of the internal area, which the browser gets in one file
 * (routes.ts).
 */
export { AppLayout } from "./layouts/AppLayout";
export { AppErrorPage } from "./pages/app/AppErrorPage";
export { AppNotFoundPage } from "./pages/app/AppNotFoundPage";
export { DashboardPage } from "./pages/app/dashboard/DashboardPage";
export {
  CustomerPage,
  NewCustomerPage,
} from "./pages/app/customers/CustomerPage";
export { CustomersPage } from "./pages/app/customers/CustomersPage";
export { EventPage } from "./pages/app/events/EventPage";
export { EventsPage } from "./pages/app/events/EventsPage";
export { InventoryPage } from "./pages/app/inventory/InventoryPage";
export { LabPage } from "./pages/app/lab/LabPage";
export { MonitoringPage } from "./pages/app/monitoring/MonitoringPage";
export { NewOrderPage } from "./pages/app/orders/NewOrderPage";
export { OrderPage } from "./pages/app/orders/OrderPage";
export { OrdersPage } from "./pages/app/orders/OrdersPage";
export { PaymentPage } from "./pages/app/payments/PaymentPage";
export { PaymentsPage } from "./pages/app/payments/PaymentsPage";
export { NewProductPage, ProductPage } from "./pages/app/products/ProductPage";
export { ProductsPage } from "./pages/app/products/ProductsPage";
