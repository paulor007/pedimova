import type { StatusTone } from "./common";
import type { PlatformService } from "./event";

/** The programs of the platform, and what each one takes care of (RF29). */
export const PLATFORM_PROGRAM = {
  GATEWAY: { name: "gateway", role: "Porta de entrada das telas" },
  MASTERDATA: { name: "masterdata-service", role: "Clientes e produtos" },
  INVENTORY: { name: "inventory-service", role: "Estoque" },
  ORDERS: { name: "order-service", role: "Pedidos" },
  PAYMENTS: { name: "payment-service", role: "Pagamentos" },
  PAYMENT_PROVIDER: { name: "payment-provider", role: "Provedor simulado" },
  NOTIFICATIONS: { name: "notification-service", role: "E-mails ao cliente" },
  OPS: { name: "ops-service", role: "Eventos e monitoramento" },
} as const;

export type PlatformProgram = keyof typeof PLATFORM_PROGRAM;

/** SLOW: it answers, and takes a second or more. */
export type ProgramStatus = "UP" | "SLOW" | "DOWN";

export const PROGRAM_STATUS: Record<
  ProgramStatus,
  { label: string; tone: StatusTone }
> = {
  UP: { label: "No ar", tone: "success" },
  SLOW: { label: "Lento", tone: "warning" },
  DOWN: { label: "Fora do ar", tone: "danger" },
};

export type ProgramHealth = Readonly<{
  program: PlatformProgram;
  status: ProgramStatus;
  /** How long it took to say that it is well; null when it did not */
  answerMs: number | null;
  /** What it answered in the last five minutes; null when nobody can say */
  calls: Readonly<{
    count: number;
    /** From 0 to 1 */
    errorRate: number;
    /** How long 95 in each 100 took at most; null when there was none */
    p95Ms: number | null;
  }> | null;
}>;

/**
 * CLOSED: the calls go on. OPEN: none goes, since the other side was not
 * answering. HALF_OPEN: a few go, to see whether it is back.
 */
export type CircuitState = "CLOSED" | "HALF_OPEN" | "OPEN";

export const CIRCUIT_STATE: Record<
  CircuitState,
  { label: string; tone: StatusTone; meaning: string }
> = {
  CLOSED: {
    label: "Fechado",
    tone: "success",
    meaning: "As chamadas passam normalmente.",
  },
  HALF_OPEN: {
    label: "Semiaberto",
    tone: "warning",
    meaning: "As próximas chamadas testam se o outro lado voltou.",
  },
  OPEN: {
    label: "Aberto",
    tone: "danger",
    meaning: "As chamadas estão bloqueadas por alguns segundos.",
  },
};

/** One program stops calling another that does not answer. */
export type Circuit = Readonly<{
  origin: PlatformProgram;
  destination: PlatformProgram;
  /** The session of the lab it is of; null for the one of everybody (RN28) */
  session: string | null;
  /** Null when its program does not say how it is */
  state: CircuitState | null;
  /** The last calls it judges by, and those that had no good answer */
  calls: number;
  failures: number;
}>;

/** How many messages a queue has. */
export type QueueLoad = Readonly<{
  queue: string;
  /** Who reads it */
  service: PlatformService;
  /** Waiting for the service to take them */
  ready: number;
  /** With the service, which has not said yet that it dealt with them */
  processing: number;
  /** That failed and wait for the next attempt */
  retrying: number;
  /** That failed for good, in the dead letter queue */
  dead: number;
  /** How many programs read it; none does while the service is down */
  readers: number;
}>;

/** How the platform is at a moment (T15). */
export type PlatformHealth = Readonly<{
  programs: readonly ProgramHealth[];
  circuits: readonly Circuit[];
  /** Null when nobody can say how they are */
  queues: readonly QueueLoad[] | null;
}>;
