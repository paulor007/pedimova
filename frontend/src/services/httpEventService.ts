import type { EventId } from "../domain/ids";
import type { Page } from "../lib/pagination";
import type {
  DeadMessage,
  EventRecord,
  EventService,
  EventSummary,
} from "./eventService";
import {
  call,
  isMissing,
  type CallMessages,
  type HttpClient,
} from "./httpClient";
import { labHeaders, type LabKey } from "./labKey";
import type {
  DeadLetterCountModel,
  DeadLettersModel,
  EventDetailModel,
  EventModel,
  OpsPaths,
} from "./opsApi";

const LIST: CallMessages = {
  unavailable: "Não foi possível carregar os eventos agora.",
};
const DETAIL: CallMessages = {
  unavailable: "Não foi possível carregar o evento agora.",
};
const DEAD: CallMessages = {
  unavailable: "Não foi possível consultar as mensagens com falha agora.",
};
const NOT_THERE =
  "Esta mensagem não está mais na DLQ: ela já foi reprocessada ou descartada.";
const SEND_BACK: CallMessages = {
  unavailable:
    "Não foi possível reprocessar agora. A mensagem continua na DLQ.",
  notFound: NOT_THERE,
};
const DISCARD: CallMessages = {
  unavailable: "Não foi possível descartar agora. A mensagem continua na DLQ.",
  notFound: NOT_THERE,
};

function summaryOf(model: EventModel): EventSummary {
  return { ...model, id: model.id as EventId };
}

const addressOf = ({ queue, key }: Pick<DeadMessage, "queue" | "key">) =>
  `/ops/dead-letters/${encodeURIComponent(queue)}/${encodeURIComponent(key)}`;

/** The trail of the ops service, over HTTP. */
export function httpEventService(
  client: HttpClient,
  labKey: LabKey,
): EventService {
  /** The messages of the lab are of the session that made them (RN30). */
  const own = () => labHeaders(labKey.read());

  return {
    list: async (query, { signal } = {}) => {
      const { body } = await call<
        OpsPaths["/ops/events"]["get"]["responses"][200]
      >(
        client,
        {
          method: "GET",
          path: "/ops/events",
          query: {
            orderNumber: query.orderNumber,
            type: query.type,
            status: query.status,
            page: query.page,
          } satisfies OpsPaths["/ops/events"]["get"]["query"],
          signal,
        },
        200,
        LIST,
      );
      return {
        ...body,
        items: body.items.map(summaryOf),
      } satisfies Page<EventSummary>;
    },
    get: async (id, { signal } = {}) => {
      try {
        const { body } = await call<EventDetailModel>(
          client,
          { method: "GET", path: `/ops/events/${id}`, signal },
          200,
          DETAIL,
        );
        return {
          ...summaryOf(body),
          content: body.content,
        } satisfies EventRecord;
      } catch (error) {
        if (isMissing(error)) {
          return null;
        }
        throw error;
      }
    },
    deadMessages: async ({ signal } = {}) => {
      const { body } = await call<DeadLettersModel>(
        client,
        {
          method: "GET",
          path: "/ops/dead-letters",
          headers: own(),
          signal,
        },
        200,
        DEAD,
      );
      return {
        total: body.total,
        messages: body.messages.map((message) => ({
          ...message,
          eventId: message.eventId as EventId | null,
        })),
      };
    },
    countDeadMessages: async ({ signal } = {}) => {
      const { body } = await call<DeadLetterCountModel>(
        client,
        { method: "GET", path: "/ops/dead-letters/count", signal },
        200,
        DEAD,
      );
      return body.total;
    },
    sendBack: async (message, { signal } = {}) => {
      await call(
        client,
        {
          method: "POST",
          path: `${addressOf(message)}/redelivery`,
          headers: own(),
          signal,
        },
        204,
        SEND_BACK,
      );
    },
    discard: async (message, { signal } = {}) => {
      await call(
        client,
        {
          method: "DELETE",
          path: addressOf(message),
          headers: own(),
          signal,
        },
        204,
        DISCARD,
      );
    },
  };
}
