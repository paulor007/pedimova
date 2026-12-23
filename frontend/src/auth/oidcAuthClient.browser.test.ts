import { afterEach, describe, expect, it, vi } from "vitest";

import type { SessionEnd } from "./authClient";
import type { InactivityState, InactivityTracker } from "./inactivity";
import { oidcAuthClient } from "./oidcAuthClient";

/*
 * The client of the identity provider at the moments when it waits: a
 * renewal or a restored session that answers only after the 30 minutes
 * without interaction, and a call of the screens past them. The library is
 * replaced by a fake whose renewals the test answers when it wants (ADR
 * 0015).
 */

const { ErrorTimeout, FakeUserManager } = vi.hoisted(() => {
  type Handler = () => void;

  /** What the library throws when the provider answers too late. */
  class ErrorTimeout extends Error {}

  /** The part of the UserManager of oidc-client-ts this client uses. */
  class FakeUserManager {
    static last: FakeUserManager;

    user: object | null = null;
    renewal: Readonly<{
      resolve: (user: object) => void;
      reject: (error: Error) => void;
    }> | null = null;
    readonly handlers = new Map<string, Handler>();
    readonly removeUser = vi.fn(async () => {
      this.user = null;
    });
    readonly events = {
      addAccessTokenExpiring: (handler: Handler) => {
        this.handlers.set("expiring", handler);
      },
      addAccessTokenExpired: (handler: Handler) => {
        this.handlers.set("expired", handler);
      },
    };

    constructor() {
      FakeUserManager.last = this;
    }

    async getUser() {
      return this.user;
    }

    /** Waits until the test answers it with answerRenewal. */
    signinSilent() {
      return new Promise<object>((resolve, reject) => {
        this.renewal = { resolve, reject };
      }).then((user) => {
        this.user = user;
        return user;
      });
    }
  }

  return { ErrorTimeout, FakeUserManager };
});

vi.mock("oidc-client-ts", () => ({
  ErrorTimeout,
  UserManager: FakeUserManager,
  InMemoryWebStorage: class {},
  WebStorageStateStore: class {},
}));

/** The user of an account of the Atendente profile, valid for 4 minutes. */
function signedInUser(expiresIn = 240) {
  return {
    access_token: `token-${expiresIn}`,
    id_token: "id-token",
    expires_in: expiresIn,
    expired: expiresIn <= 0,
    profile: { perfis: ["ATTENDANT"], name: "Rafael Lima" },
  };
}

/**
 * A count of inactivity whose limit the test says when it passes, and which
 * starts over when another tab signs in, as the shared moment does.
 */
function fakeActivity() {
  let over = false;
  const tracker: InactivityTracker = {
    state: (): InactivityState =>
      over ? { phase: "ended" } : { phase: "active" },
    subscribe: () => () => {},
    isOver: () => over,
    stay: vi.fn(),
    restart: () => {},
    forget: () => {},
    stop: () => {},
  };
  return {
    tracker,
    passLimit: () => {
      over = true;
    },
    signInElsewhere: () => {
      over = false;
    },
  };
}

/** The client of a page that has just opened, without a session yet. */
function newClient() {
  const activity = fakeActivity();
  const client = oidcAuthClient(
    {
      authority: "http://localhost:8180/realms/pedimova",
      clientId: "pedimova-web",
      appOrigin: window.location.origin,
    },
    activity.tracker,
  );
  return { client, manager: FakeUserManager.last, ...activity };
}

/** The client with a session open in this tab. */
async function signedInClient(user = signedInUser()) {
  const { client, manager, ...activity } = newClient();
  manager.user = user;
  const ends: SessionEnd[] = [];
  client.onSessionEnded((end) => ends.push(end));
  // The screens read the session once, as the internal area does.
  expect(await client.currentSession({ restore: false })).toMatchObject({
    status: "allowed",
  });
  return { client, manager, ends, ...activity };
}

/** Lets the promises that wait on each other settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The provider, asked whether it answers, waits until the test says so. */
function heldProvider() {
  let answer: (answers: boolean) => void = () => {};
  const answered = new Promise<boolean>((resolve) => {
    answer = resolve;
  });
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    if (!(await answered)) {
      throw new TypeError("Failed to fetch");
    }
    return new Response("{}");
  });
  return { answer };
}

/** What another tab tells the others when it ends the session. */
function tellFromAnotherTab(message: "inactive" | "signed-out") {
  const channel = new BroadcastChannel("pedimova:sessao");
  channel.postMessage(message);
  channel.close();
}

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe("the token for the calls of the screens", () => {
  it("is handed out while the person uses the platform", async () => {
    const { client } = await signedInClient();

    expect(await client.accessToken()).toBe("token-240");
  });

  // The end for lack of use is on its way, and the token is still valid.
  it("is not handed out past the limit, even while still valid", async () => {
    const { client, passLimit } = await signedInClient();

    passLimit();

    expect(await client.accessToken()).toBeNull();
  });

  it("comes from a renewal that ends before the limit", async () => {
    const { client, manager } = await signedInClient(signedInUser(5));

    const token = client.accessToken();
    await settle();
    manager.renewal?.resolve(signedInUser(300));

    expect(await token).toBe("token-300");
  });

  it("is not handed out from a renewal that ends past the limit", async () => {
    const { client, manager, passLimit } = await signedInClient(
      signedInUser(5),
    );

    const token = client.accessToken();
    await settle();
    passLimit();
    manager.renewal?.resolve(signedInUser(300));

    expect(await token).toBeNull();
  });
});

describe("a screen that opens with an expired token", () => {
  it("opens with a renewal that ends before the limit", async () => {
    const { client, manager } = await signedInClient();
    manager.user = signedInUser(0);

    const check = client.currentSession();
    await settle();
    manager.renewal?.resolve(signedInUser(300));

    expect(await check).toMatchObject({ status: "allowed" });
  });

  it("does not open with a renewal that ends past the limit", async () => {
    const { client, manager, passLimit } = await signedInClient();
    manager.user = signedInUser(0);

    const check = client.currentSession();
    await settle();
    passLimit();
    manager.renewal?.resolve(signedInUser(300));

    expect(await check).toEqual({ status: "inactive" });
  });
});

describe("a session that the API or a renewal refuses", () => {
  it("ends as expired before the limit", async () => {
    const { client, manager, ends } = await signedInClient();

    client.reportSessionEnded();
    await settle();

    expect(ends).toEqual(["expired"]);
    expect(manager.removeUser).toHaveBeenCalledOnce();
  });

  // The end for lack of use removes the session itself, after reading the
  // ID token that spares the confirmation page of the provider.
  it("is left to the end for lack of use past the limit", async () => {
    const { client, manager, ends, passLimit } = await signedInClient();

    passLimit();
    client.reportSessionEnded();
    await settle();

    expect(ends).toEqual([]);
    expect(manager.removeUser).not.toHaveBeenCalled();
  });

  it("is left to the end for lack of use when the renewal fails past it", async () => {
    const { manager, ends, passLimit } = await signedInClient();
    manager.user = signedInUser(0);

    manager.handlers.get("expired")?.();
    await settle();
    passLimit();
    manager.renewal?.reject(new Error("invalid_grant"));
    await settle();

    expect(ends).toEqual([]);
    expect(manager.removeUser).not.toHaveBeenCalled();
  });
});

// 30 seconds before the token expires, while the person uses the platform.
describe("the renewal before the token expires", () => {
  it("ends the session at once when the provider refuses it", async () => {
    const { manager, ends } = await signedInClient();

    manager.handlers.get("expiring")?.();
    await settle();
    manager.renewal?.reject(new Error("invalid_grant"));
    await settle();

    expect(ends).toEqual(["expired"]);
    expect(manager.removeUser).toHaveBeenCalledOnce();
  });

  // Tried again at the next call of the screens, or when the token expires.
  it("keeps the session when the provider answers too late", async () => {
    const { manager, ends } = await signedInClient();

    manager.handlers.get("expiring")?.();
    await settle();
    manager.renewal?.reject(new ErrorTimeout("no answer in time"));
    await settle();

    expect(ends).toEqual([]);
    expect(manager.removeUser).not.toHaveBeenCalled();
  });

  it("is left to the end for lack of use when refused past the limit", async () => {
    const { manager, ends, passLimit } = await signedInClient();

    manager.handlers.get("expiring")?.();
    await settle();
    passLimit();
    manager.renewal?.reject(new Error("invalid_grant"));
    await settle();

    expect(ends).toEqual([]);
    expect(manager.removeUser).not.toHaveBeenCalled();
  });
});

// A reload or a new tab moments before the limit: the page waits for the
// provider twice, to know whether it answers and to get the session.
describe("a page that opens before the limit", () => {
  it("restores the session that the provider keeps", async () => {
    const { answer } = heldProvider();
    const { client, manager, tracker } = newClient();

    const check = client.currentSession();
    answer(true);
    await settle();
    manager.renewal?.resolve(signedInUser());

    expect(await check).toMatchObject({ status: "allowed" });
    expect(tracker.stay).toHaveBeenCalledOnce();
  });

  // Asking for it would renew, in the provider, a session that is over.
  it("does not ask for the session when the limit passes before the provider answers", async () => {
    const { answer } = heldProvider();
    const { client, manager, passLimit } = newClient();

    const check = client.currentSession();
    await settle();
    passLimit();
    answer(true);
    await settle();
    const asked = manager.renewal !== null;
    manager.renewal?.resolve(signedInUser());

    expect(asked).toBe(false);
    expect(await check).toEqual({ status: "inactive" });
  });

  it("drops a session that arrives past the limit, even after another tab signs in", async () => {
    const { answer } = heldProvider();
    const { client, manager, passLimit, signInElsewhere } = newClient();

    const check = client.currentSession();
    answer(true);
    await settle();
    passLimit();
    manager.renewal?.resolve(signedInUser());

    expect(await check).toEqual({ status: "inactive" });
    signInElsewhere();
    expect(await client.accessToken()).toBeNull();
    expect(await client.currentSession()).toEqual({ status: "inactive" });
  });

  it("tells the lack of use when the limit passes and the provider does not answer", async () => {
    const { answer } = heldProvider();
    const { client, passLimit } = newClient();

    const check = client.currentSession();
    await settle();
    passLimit();
    answer(false);

    expect(await check).toEqual({ status: "inactive" });
  });
});

// The provider answered in time, but the answer reaches the tab after the
// session ended in it: kept, it would open the area again, with the account
// of before, as soon as another tab signs in.
describe("a renewal that arrives after the end of the session", () => {
  it("is dropped after the end for lack of use", async () => {
    const { client, manager, ends, passLimit, signInElsewhere } =
      await signedInClient();

    manager.handlers.get("expiring")?.();
    await settle();
    passLimit();
    tellFromAnotherTab("inactive");
    await vi.waitFor(() => expect(ends).toEqual(["inactive"]));
    manager.renewal?.resolve(signedInUser(300));
    await settle();
    signInElsewhere();

    expect(await client.accessToken()).toBeNull();
    expect(await client.currentSession({ restore: false })).toBeNull();
  });

  it("is dropped after the person leaves in another tab", async () => {
    const { client, manager, ends } = await signedInClient();

    manager.handlers.get("expiring")?.();
    await settle();
    tellFromAnotherTab("signed-out");
    await vi.waitFor(() => expect(ends).toEqual(["signed-out-elsewhere"]));
    manager.renewal?.resolve(signedInUser(300));
    await settle();

    expect(await client.accessToken()).toBeNull();
    expect(await client.currentSession({ restore: false })).toBeNull();
  });

  // Until then the end still has to read the ID token, which spares the
  // confirmation page of the provider.
  it("is left for the end to remove while the end is on its way", async () => {
    const { manager, passLimit } = await signedInClient();

    manager.handlers.get("expiring")?.();
    await settle();
    passLimit();
    manager.renewal?.resolve(signedInUser(300));
    await settle();

    expect(manager.removeUser).not.toHaveBeenCalled();
    expect(manager.user).toMatchObject({ id_token: "id-token" });
  });
});
