import { browserPlatformStore } from "../storage/platformStore";
import { DEFAULT_BACKEND } from "./demoBackend";
import { demoOrderService } from "./demoOrderService";
import type { OrderService } from "./orderService";

/** Every service a screen may use. */
export type PlatformServices = Readonly<{
  orders: OrderService;
}>;

/**
 * The services of this browser. It is the only place that knows they come
 * from the demonstration: when the backend arrives, this function switches
 * to it and no screen has to change.
 */
export function browserServices(): PlatformServices {
  const store = browserPlatformStore();
  return { orders: demoOrderService(store, DEFAULT_BACKEND) };
}
