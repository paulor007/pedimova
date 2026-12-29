import type { PlatformStore } from "../storage/platformStore";
import type { CustomerService } from "./customerService";
import { DEFAULT_BACKEND, type DemoBackend } from "./demoBackend";
import { demoCustomerService } from "./demoCustomerService";
import { demoEventService } from "./demoEventService";
import { demoInventoryService } from "./demoInventoryService";
import { demoMonitoringService } from "./demoMonitoringService";
import { demoNotificationService } from "./demoNotificationService";
import { demoOrderService } from "./demoOrderService";
import { demoPaymentService } from "./demoPaymentService";
import { demoProductService } from "./demoProductService";
import type { EventService } from "./eventService";
import { apiBaseUrl, httpClient } from "./httpClient";
import { httpCustomerService } from "./httpCustomerService";
import { httpEventService } from "./httpEventService";
import { httpInventoryService } from "./httpInventoryService";
import { httpMonitoringService } from "./httpMonitoringService";
import { httpNotificationService } from "./httpNotificationService";
import { httpOrderService } from "./httpOrderService";
import { httpPaymentService } from "./httpPaymentService";
import { httpProductService } from "./httpProductService";
import type { InventoryService } from "./inventoryService";
import type { MonitoringService } from "./monitoringService";
import type { NotificationService } from "./notificationService";
import type { OrderService } from "./orderService";
import type { PaymentService } from "./paymentService";
import type { ProductService } from "./productService";

/** Every service a screen may use. */
export type PlatformServices = Readonly<{
  orders: OrderService;
  customers: CustomerService;
  products: ProductService;
  inventory: InventoryService;
  payments: PaymentService;
  notifications: NotificationService;
  events: EventService;
  monitoring: MonitoringService;
}>;

/** The services of the demonstration, all over the same store. */
export function demoServices(
  store: PlatformStore,
  backend: DemoBackend = DEFAULT_BACKEND,
): PlatformServices {
  return {
    orders: demoOrderService(store, backend),
    customers: demoCustomerService(store, backend),
    products: demoProductService(store, backend),
    inventory: demoInventoryService(store, backend),
    payments: demoPaymentService(store, backend),
    notifications: demoNotificationService(store, backend),
    events: demoEventService(backend),
    monitoring: demoMonitoringService(backend),
  };
}

/** How the services reach the session, without knowing where it comes from. */
export type SessionAccess = Readonly<{
  /** The access token of the session, or null without one */
  accessToken: () => Promise<string | null>;
  /** An API no longer accepts the session */
  onUnauthorized: () => void;
}>;

/**
 * The services of this browser, and the only place that knows where each
 * area comes from (ADR 0002). All of them come from the API, whose gateway
 * passes each call on to its service with the token of the session.
 */
export function browserServices(
  session: SessionAccess,
  baseUrl: string = apiBaseUrl(),
): PlatformServices {
  const api = httpClient({ baseUrl, ...session });

  return {
    customers: httpCustomerService(api),
    products: httpProductService(api),
    inventory: httpInventoryService(api),
    orders: httpOrderService(api),
    payments: httpPaymentService(api),
    notifications: httpNotificationService(api),
    events: httpEventService(api),
    monitoring: httpMonitoringService(api),
  };
}
