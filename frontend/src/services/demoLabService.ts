import { serve, type DemoBackend } from "./demoBackend";
import type { LabService } from "./labService";
import type { CallOptions } from "./serviceCall";

/** The demonstration has no programs to break: no session ever starts. */
export function demoLabService(backend: DemoBackend): LabService {
  const refuse = ({ signal }: CallOptions = {}) =>
    serve(
      backend,
      { area: "LAB", failure: "O laboratório exige a API.", signal },
      (): Promise<never> =>
        Promise.reject(new Error("The demonstration has no programs")),
    );

  return {
    started: () => false,
    subscribe: () => () => {},
    now: refuse,
    start: refuse,
    end: refuse,
    turnOn: (_fault, options) => refuse(options),
    turnOff: (_fault, options) => refuse(options),
    restore: refuse,
    circuit: refuse,
  };
}
