import { paginate } from "../lib/pagination";
import { refuseWrite, serve, type DemoBackend } from "./demoBackend";
import type { EventService } from "./eventService";
import { ROWS_PER_PAGE } from "./serviceCall";

const LIST = "Não foi possível carregar os eventos agora.";
const DEAD = "Não foi possível consultar as mensagens com falha agora.";

/**
 * The trail of the demonstration, which has no services that tell each other
 * anything: it is empty, and no message fails.
 */
export function demoEventService(backend: DemoBackend): EventService {
  const answer = <Result>(
    failure: string,
    result: Result,
    signal: AbortSignal | undefined,
  ) => serve(backend, { area: "EVENTS", failure, signal }, async () => result);

  return {
    list: (query, { signal } = {}) =>
      answer(LIST, paginate([], query.page ?? 1, ROWS_PER_PAGE), signal),
    get: (_id, { signal } = {}) =>
      answer("Não foi possível carregar o evento agora.", null, signal),
    deadMessages: ({ signal } = {}) =>
      answer(DEAD, { messages: [], total: 0 }, signal),
    countDeadMessages: ({ signal } = {}) => answer(DEAD, 0, signal),
    sendBack: (_message, { signal } = {}) =>
      refuseWrite(backend, { area: "EVENTS", signal }),
    discard: (_message, { signal } = {}) =>
      refuseWrite(backend, { area: "EVENTS", signal }),
  };
}
