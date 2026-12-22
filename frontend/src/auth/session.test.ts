import { describe, expect, it } from "vitest";

import { checkSession, profilesOf } from "./session";

describe("the profiles of an ID token", () => {
  it("are the four profiles in the perfis claim, in their order", () => {
    expect(profilesOf({ perfis: ["FINANCE", "ADMIN"] })).toEqual([
      "ADMIN",
      "FINANCE",
    ]);
  });

  it.each([
    ["no claim", {}],
    ["a claim that is not a list", { perfis: "ADMIN" }],
    ["names written another way", { perfis: ["admin", "ROLE_ADMIN"] }],
    ["roles of Keycloak", { perfis: ["default-roles-pedimova"] }],
    [
      "roles in other claims",
      { roles: ["ADMIN"], realm_access: { roles: ["ADMIN"] } },
    ],
  ])("are none with %s", (_case, claims) => {
    expect(profilesOf(claims)).toEqual([]);
  });
});

describe("the session of an account", () => {
  const stockClerk = { perfis: ["STOCK_CLERK"], name: "Joana Ribeiro" };

  it("is allowed for a profile the account has", () => {
    expect(checkSession(stockClerk, "STOCK_CLERK")).toEqual({
      status: "allowed",
      session: { profile: "STOCK_CLERK", userName: "Joana Ribeiro" },
    });
  });

  // Choosing Administrador and signing in with the account of the
  // Estoquista enters no profile at all.
  it.each(["ADMIN", "ATTENDANT", "FINANCE"] as const)(
    "is denied for %s, which the account lacks",
    (chosen) => {
      expect(checkSession(stockClerk, chosen)).toEqual({
        status: "denied",
        profile: chosen,
      });
    },
  );

  it("takes the profile of the account when none was chosen", () => {
    expect(checkSession(stockClerk, null)).toMatchObject({
      status: "allowed",
      session: { profile: "STOCK_CLERK" },
    });
  });

  it("is denied to an account without any of the four profiles", () => {
    expect(checkSession({ perfis: [] }, null)).toEqual({
      status: "denied",
      profile: null,
    });
    expect(checkSession({ name: "Alguém" }, "ADMIN")).toEqual({
      status: "denied",
      profile: "ADMIN",
    });
  });

  it("is denied to an account with more than one profile, whatever was chosen", () => {
    const twoProfiles = { perfis: ["ADMIN", "FINANCE"] };

    expect(checkSession(twoProfiles, "ADMIN")).toEqual({
      status: "denied",
      profile: null,
    });
    expect(checkSession(twoProfiles, null)).toEqual({
      status: "denied",
      profile: null,
    });
  });

  it("names the person, or the user, of the account", () => {
    expect(
      checkSession({ perfis: ["ADMIN"], preferred_username: "admin" }, null),
    ).toMatchObject({ session: { userName: "admin" } });
    expect(checkSession({ perfis: ["ADMIN"], name: " " }, null)).toMatchObject({
      session: { userName: "Usuário" },
    });
  });
});
