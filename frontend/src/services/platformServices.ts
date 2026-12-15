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

/**
 * The services of this browser, and the only place that knows where each
 * area comes from (ADR 0002). Products and customers come from the API of
 * the masterdata service, which reads and writes them; the areas whose
 * service is still to come keep the demonstration, which only reads.
 */
export function browserServices(
  baseUrl: string = apiBaseUrl(),
): PlatformServices {
  const masterdata = httpClient({ baseUrl });

  return {
    ...demoServices(browserPlatformStore(), DEFAULT_BACKEND),
    customers: httpCustomerService(masterdata),
    products: httpProductService(masterdata),
  };
}
