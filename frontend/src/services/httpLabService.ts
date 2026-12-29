import {
  call,
  type CallMessages,
  type HttpClient,
  type HttpRequest,
} from "./httpClient";
import { labHeaders, type LabKey } from "./labKey";
import type { LabService } from "./labService";
import type {
  CircuitModel,
  LabModel,
  LabSessionModel,
  LabStartModel,
} from "./opsApi";
import { ServiceError, type CallOptions } from "./serviceCall";

const READ: CallMessages = {
  unavailable: "Não foi possível consultar o laboratório agora.",
};
const START: CallMessages = {
  unavailable: "Não foi possível iniciar a sessão agora. Tente de novo.",
};
const CHANGE: CallMessages = {
  unavailable:
    "O laboratório não respondeu agora. Confira as falhas antes de tentar de novo.",
};
const END: CallMessages = {
  unavailable: "Não foi possível encerrar a sessão agora. Tente de novo.",
};

/** The lab of the ops service, over HTTP. */
export function httpLabService(client: HttpClient, key: LabKey): LabService {
  /** Asks in the name of the session; one that is over is of no more use. */
  async function ask<Body>(
    request: Pick<HttpRequest, "method" | "path">,
    { signal }: CallOptions,
    success: number,
    messages: CallMessages,
  ): Promise<Body> {
    const own = key.read();
    try {
      const { body } = await call<Body>(
        client,
        { ...request, headers: labHeaders(own), signal },
        success,
        messages,
      );
      return body;
    } catch (error) {
      if (error instanceof ServiceError && error.kind === "LAB_ENDED") {
        forget(own);
      }
      throw error;
    }
  }

  /** Unless another tab started a session meanwhile. */
  function forget(own: string | null) {
    if (own !== null && key.read() === own) {
      key.forget();
    }
  }

  const change = (
    method: "PUT" | "DELETE",
    path: string,
    options: CallOptions,
  ) =>
    ask<LabSessionModel>(
      { method, path: `/ops/lab/session/faults${path}` },
      options,
      200,
      CHANGE,
    );

  return {
    started: () => key.read() !== null,
    subscribe: key.subscribe,
    now: async (options = {}) => {
      const own = key.read();
      const lab = await ask<LabModel>(
        { method: "GET", path: "/ops/lab" },
        options,
        200,
        READ,
      );
      if (lab.session === null) {
        forget(own);
      }
      return lab;
    },
    start: async ({ signal } = {}) => {
      const { body } = await call<LabStartModel>(
        client,
        { method: "POST", path: "/ops/lab/sessions", signal },
        201,
        START,
      );
      key.keep(body.key);
      return body.session;
    },
    end: async (options = {}) => {
      const own = key.read();
      await ask(
        { method: "DELETE", path: "/ops/lab/session" },
        options,
        204,
        END,
      );
      forget(own);
    },
    turnOn: (fault, options = {}) => change("PUT", `/${fault}`, options),
    turnOff: (fault, options = {}) => change("DELETE", `/${fault}`, options),
    restore: (options = {}) => change("DELETE", "", options),
    circuit: (options = {}) =>
      ask<CircuitModel>(
        { method: "GET", path: "/ops/lab/session/circuit" },
        options,
        200,
        READ,
      ),
  };
}
