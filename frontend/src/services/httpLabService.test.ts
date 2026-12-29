import { describe, expect, it } from "vitest";

import { fakeApi, fakeLabKey, problem, type FakeAnswer } from "./fakeApi";
import { httpLabService } from "./httpLabService";
import type { LabModel, LabSessionModel } from "./opsApi";

const SESSION: LabSessionModel = {
  code: "lab-7f3kq2mzab4cdefg",
  startedAt: "2026-12-29T17:22:00Z",
  startedBy: "Marina Duarte",
  endsAt: "2026-12-29T17:52:00Z",
  faults: [],
};

const OPEN: LabModel = {
  session: SESSION,
  inUse: 2,
  places: 5,
  nextPlaceAt: null,
};

const ENDED = problem(
  409,
  undefined,
  "urn:pedimova:problem:lab-session-not-open",
);

function setup(answer: FakeAnswer, own: string | null = "a-chave") {
  const api = fakeApi(() => answer);
  const key = fakeLabKey(own);
  return { api, key, lab: httpLabService(api.client, key) };
}

describe("the session of the lab over HTTP", () => {
  it("starts, and its key stays only in the browser", async () => {
    const { api, key, lab } = setup(
      { status: 201, body: { key: "chave-nova", session: SESSION } },
      null,
    );

    expect(lab.started()).toBe(false);
    expect(await lab.start()).toEqual(SESSION);

    expect(api.requests[0]).toMatchObject({
      method: "POST",
      path: "/ops/lab/sessions",
    });
    expect(key.read()).toBe("chave-nova");
    expect(lab.started()).toBe(true);
  });

  it("does not start when every place is taken", async () => {
    const { key, lab } = setup(
      problem(409, undefined, "urn:pedimova:problem:lab-full"),
      null,
    );

    await expect(lab.start()).rejects.toMatchObject({
      kind: "LAB_FULL",
      message:
        "Todas as vagas do laboratório estão ocupadas. Tente de novo em instantes.",
    });
    expect(key.read()).toBeNull();
  });

  it("is told by its key", async () => {
    const { api, lab } = setup({ status: 200, body: OPEN });

    expect(await lab.now()).toEqual(OPEN);
    expect(api.requests[0].headers["x-lab-session"]).toBe("a-chave");
  });

  it("asks without a key when there is none", async () => {
    const { api, lab } = setup(
      { status: 200, body: { ...OPEN, session: null } },
      null,
    );

    expect(await lab.now()).toMatchObject({ session: null, inUse: 2 });
    expect(api.requests[0].headers["x-lab-session"]).toBeUndefined();
  });

  it("forgets the key of a session that ended by itself", async () => {
    const { key, lab } = setup({
      status: 200,
      body: { ...OPEN, session: null },
    });

    await lab.now();

    expect(key.read()).toBeNull();
  });

  // Another tab started one while the answer about the old one was coming.
  it("keeps the key of a session started meanwhile", async () => {
    const key = fakeLabKey("chave-velha");
    const lab = httpLabService(
      fakeApi(() => {
        key.keep("chave-nova");
        return { status: 200, body: { ...OPEN, session: null } };
      }).client,
      key,
    );

    await lab.now();

    expect(key.read()).toBe("chave-nova");
  });

  it("ends, and the key with it", async () => {
    const { api, key, lab } = setup({ status: 204 });

    await lab.end();

    expect(api.requests[0]).toMatchObject({
      method: "DELETE",
      path: "/ops/lab/session",
    });
    expect(key.read()).toBeNull();
  });

  it("keeps the key when the lab does not answer", async () => {
    const { key, lab } = setup(problem(503));

    await expect(lab.now()).rejects.toMatchObject({ kind: "UNAVAILABLE" });
    await expect(lab.end()).rejects.toMatchObject({ kind: "UNAVAILABLE" });
    expect(key.read()).toBe("a-chave");
  });
});

describe("the faults of the lab over HTTP", () => {
  it("are turned on and off, one or all", async () => {
    const { api, lab } = setup({ status: 200, body: SESSION });

    expect(await lab.turnOn("PROVIDER_DOWN")).toEqual(SESSION);
    await lab.turnOff("PROVIDER_DOWN");
    await lab.restore();

    expect(
      api.requests.map(
        ({ method, path, headers }) =>
          `${method} ${path} ${headers["x-lab-session"]}`,
      ),
    ).toEqual([
      "PUT /ops/lab/session/faults/PROVIDER_DOWN a-chave",
      "DELETE /ops/lab/session/faults/PROVIDER_DOWN a-chave",
      "DELETE /ops/lab/session/faults a-chave",
    ]);
  });

  it("change nothing once the session is over", async () => {
    const { key, lab } = setup(ENDED);

    await expect(lab.turnOn("MAIL_FAILING")).rejects.toMatchObject({
      kind: "LAB_ENDED",
      message:
        "A sessão de laboratório deste navegador terminou. Inicie outra para continuar.",
    });
    expect(key.read()).toBeNull();
  });
});

it("tells the circuit of the session", async () => {
  const circuit = {
    origin: "PAYMENTS",
    destination: "PAYMENT_PROVIDER",
    session: SESSION.code,
    state: "OPEN",
    calls: 5,
    failures: 5,
  };
  const { api, lab } = setup({ status: 200, body: circuit });

  expect(await lab.circuit()).toEqual(circuit);
  expect(api.requests[0]).toMatchObject({
    method: "GET",
    path: "/ops/lab/session/circuit",
  });
});
