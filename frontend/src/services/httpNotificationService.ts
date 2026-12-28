import type { NotificationId } from "../domain/ids";
import { call, type CallMessages, type HttpClient } from "./httpClient";
import type { NotificationModel } from "./notificationApi";
import type {
  NotificationRecord,
  NotificationService,
} from "./notificationService";

const LIST: CallMessages = {
  unavailable: "Não foi possível carregar as notificações agora.",
};

function recordOf(model: NotificationModel): NotificationRecord {
  return { ...model, id: model.id as NotificationId };
}

/** The e-mails of the notification service, over HTTP. */
export function httpNotificationService(
  client: HttpClient,
): NotificationService {
  return {
    ofOrder: async (orderNumber, { signal } = {}) => {
      const { body } = await call<NotificationModel[]>(
        client,
        { method: "GET", path: `/notifications/orders/${orderNumber}`, signal },
        200,
        LIST,
      );
      return body.map(recordOf);
    },
  };
}
