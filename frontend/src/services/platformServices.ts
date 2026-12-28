import {
  browserPlatformStore,
  type PlatformStore,
} from "../storage/platformStore";
import type { CustomerService } from "./customerService";
import { DEFAULT_BACKEND, type DemoBackend } from "./demoBackend";
import { demoCustomerService } from "./demoCustomerService";
import { demoInventoryService } from "./demoInventoryService";
import { demoOrderService } from "./demoOrderService";
import { demoPaymentService } from "./demoPaymentService";
import { demoProductService } from "./demoProductService";
import { apiBaseUrl, httpClient } from "./httpClient";
import { httpCustomerService } from "./httpCustomerService";
import { httpInventoryService } from "./httpInventoryService";
import { httpOrderService } from "./httpOrderService";
import { httpProductService } from "./httpProductService";
import type { InventoryService } from "./inventoryService";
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
}>;

/** The services of the demonstration, all over the same store. */
export function demoServices(
  store: PlatformStore,
  backend: DemoBackend,
): PlatformServices {
  return {
    orders: demoOrderService(store, backend),
    customers: demoCustomerService(store, backend),
    products: demoProductService(store, backend),
    inventory: demoInventoryService(store, backend),
    payments: demoPaymentService(store, backend),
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
 * area comes from (ADR 0002). Orders, products, customers and the stock
 * come from the API, whose gateway passes each call on to its service with
 * the token of the session; the payments, whose service is still to come,
 * keep the demonstration, which only reads.
 */
export function browserServices(
  session: SessionAccess,
  baseUrl: string = apiBaseUrl(),
): PlatformServices {
  const api = httpClient({ baseUrl, ...session });

  return {
    ...demoServices(browserPlatformStore(), DEFAULT_BACKEND),
    customers: httpCustomerService(api),
    products: httpProductService(api),
    inventory: httpInventoryService(api),
    orders: httpOrderService(api),
  };
}
