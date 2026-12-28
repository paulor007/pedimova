import type { PlatformStore } from "../storage/platformStore";
import { serve, type DemoBackend } from "./demoBackend";
import type { NotificationService } from "./notificationService";

/** The e-mails of the demonstration, answered from the platform store. */
export function demoNotificationService(
  store: PlatformStore,
  backend: DemoBackend,
): NotificationService {
  return {
    ofOrder: (orderNumber, { signal } = {}) =>
      serve(
        backend,
        {
          area: "NOTIFICATIONS",
          failure: "Não foi possível carregar as notificações agora.",
          signal,
        },
        async () => {
          const { orders, notifications } = await store.read();
          const order = orders.find(({ number }) => number === orderNumber);
          return notifications
            .filter(({ orderId }) => orderId === order?.id)
            .map(({ id, kind, status, attempts, createdAt, updatedAt }) => ({
              id,
              kind,
              status,
              attempts,
              // Nothing moves by itself in the demonstration.
              nextTryAt: null,
              createdAt,
              updatedAt,
            }));
        },
      ),
  };
}
