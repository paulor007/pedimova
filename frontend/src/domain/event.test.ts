import { describe, expect, it } from "vitest";

import { failureOf, overallStatus, type DeliveryStatus } from "./event";

describe("how an event stands as a whole", () => {
  it.each<[DeliveryStatus[], DeliveryStatus | null]>([
    [["PROCESSED", "DEAD", "RETRYING"], "DEAD"],
    [["PROCESSED", "RETRYING", "WAITING"], "RETRYING"],
    [["PROCESSED", "WAITING"], "WAITING"],
    [["PROCESSED", "DISCARDED"], "DISCARDED"],
    [["PROCESSED", "PROCESSED"], "PROCESSED"],
    [[], null],
  ])("%j is %s", (statuses, overall) => {
    expect(overallStatus(statuses.map((status) => ({ status })))).toBe(overall);
  });
});

describe("why a message failed", () => {
  it.each([
    [
      "NotificationGivenUpException",
      5,
      "Falha ao enviar o e-mail, em 5 tentativas",
    ],
    [
      "MailNotSentException",
      1,
      "O servidor de e-mail não aceitou a mensagem, em 1 tentativa",
    ],
    ["NewException", null, "Erro no serviço (NewException)"],
    ["constructor", null, "Erro no serviço (constructor)"],
    [null, null, "O serviço não disse o motivo"],
  ])("%s, in %s attempts: %s", (reason, attempts, text) => {
    expect(failureOf({ reason, attempts })).toBe(text);
  });
});
