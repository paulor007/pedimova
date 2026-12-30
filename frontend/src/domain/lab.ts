import type { IsoDateTime } from "./common";

/**
 * What a session of the lab can break, only for the orders created in it
 * (RN27). The rest of the platform goes on as always.
 */
export const LAB_FAULT = {
  PROVIDER_SLOW: {
    label: "Provedor lento",
    effect:
      "O provedor demora 5 segundos, mais do que a plataforma espera. A cobrança é tentada de novo.",
  },
  PROVIDER_DOWN: {
    label: "Provedor fora do ar",
    effect:
      "O provedor responde com erro. Depois de algumas falhas, o circuito da sessão abre.",
  },
  CARDS_REFUSED: {
    label: "Recusar todos os cartões",
    effect:
      "O banco diz não a qualquer cartão, também aos aprovados nos testes.",
  },
  MAIL_FAILING: {
    label: "Falha no envio de e-mail",
    effect:
      "Nenhum e-mail sai. Depois de cinco tentativas, a mensagem vai para a DLQ, a fila das que falharam.",
  },
} as const;

export type LabFault = keyof typeof LAB_FAULT;

export const LAB_FAULTS = Object.keys(LAB_FAULT) as LabFault[];

/** A session of the lab: one for each browser that starts it (RN26). */
export type LabSession = Readonly<{
  /** What the orders of the session are marked with; it opens nothing */
  code: string;
  startedAt: IsoDateTime;
  /** The name of the person */
  startedBy: string;
  /** When it ends by itself, if nobody uses it until then (RN29) */
  endsAt: IsoDateTime;
  /** What is broken now, and until when */
  faults: readonly Readonly<{ fault: LabFault; until: IsoDateTime }>[];
}>;

/** The lab, as one browser sees it. */
export type Lab = Readonly<{
  /** The session of this browser; null when it has none open */
  session: LabSession | null;
  /** How many sessions are open, and how many can be (RN31) */
  inUse: number;
  places: number;
  /** When a place opens at the latest; null when there is one now */
  nextPlaceAt: IsoDateTime | null;
}>;

/** How people tell a session from the others, as in "lab-7F3K". */
export function shortLabCode(code: string): string {
  return `lab-${code.replace(/^lab-/, "").slice(0, 4).toUpperCase()}`;
}
