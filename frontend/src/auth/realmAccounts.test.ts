import { describe, expect, it } from "vitest";

import { isUserProfile } from "../domain/userProfile";
import realm from "../../../keycloak/realm/pedimova-realm.json";
import publicPassword from "../../../demo/password?raw";
import { demoAccountName, publicDemoAccount } from "./demoAccounts";

const people = realm.users.filter((user) => !user.serviceAccountClientId);
const services = realm.users.filter((user) => user.serviceAccountClientId);

// Each account has exactly one of the four profiles (ADR 0014). The screens
// and the API refuse an account with more; this keeps the accounts of the
// realm file inside the rule before anyone tries to enter with them.
describe("the accounts of the realm", () => {
  it.each(people.map((user) => [user.username, user.realmRoles]))(
    "%s has exactly one profile, and no role of a service",
    (_username, roles) => {
      expect(roles.filter(isUserProfile)).toHaveLength(1);
      expect(roles).not.toContain("RECORD_USE");
      expect(roles).not.toContain("ORDER_RECORDS");
    },
  );

  // A service enters with an account of its own (ADR 0020), which does one
  // thing: no profile, and no password for a person to enter with.
  it("give each service only its own role", () => {
    expect(
      services.map((user) => [user.serviceAccountClientId, user.realmRoles]),
    ).toEqual([
      ["inventory-service", ["RECORD_USE"]],
      ["order-service", ["ORDER_RECORDS"]],
    ]);
  });

  it.each(services.map((user) => [user.username, user]))(
    "%s has no password",
    (_username, user) => {
      expect(user.credentials).toBeUndefined();
    },
  );
});

// A password goes only to the login page (ADR 0014). Keycloak gives every
// realm an admin-cli that takes one straight at the address of the tokens:
// only declaring it here turns it off.
describe("the clients of the realm", () => {
  it.each(realm.clients.map((client) => [client.clientId, client]))(
    "%s takes no password outside the login page",
    (_clientId, client) => {
      expect(client.directAccessGrantsEnabled).toBe(false);
      expect(client.implicitFlowEnabled).toBe(false);
    },
  );

  it("leave out the admin-cli of Keycloak", () => {
    const cli = realm.clients.find((client) => client.clientId === "admin-cli");
    expect(cli?.enabled).toBe(false);
  });
});

// The accounts are shared by whoever tries the platform. Keycloak lets who is
// in ask for a page that changes the password, by the address of the login:
// one person would shut the door for all the others.
it("let nobody change an account from inside", () => {
  expect(
    realm.requiredActions
      .filter(({ enabled }) => enabled)
      .map(({ alias }) => alias),
  ).toEqual(["update_user_locale"]);
});

// The API does not ask the provider about each token, so a copy of one is
// accepted until it expires: that has to come soon (ADR 0019).
it("gives access tokens of two minutes at most", () => {
  expect(realm.accessTokenLifespan).toBeLessThanOrEqual(120);
});

describe("the account that the screens name for each profile", () => {
  it.each(people.map((user) => [user.username, user]))(
    "%s is the one of the realm",
    (_username, user) => {
      const profile = user.realmRoles.find(isUserProfile)!;
      expect(publicDemoAccount(profile).username).toBe(user.username);
      expect(demoAccountName(profile)).toBe(
        `${user.firstName} ${user.lastName}`,
      );
    },
  );

  // In the public demonstration (ADR 0039) Keycloak reads it from that file.
  it("opens with the password of demo/password", () => {
    expect(publicDemoAccount("ADMIN").password).toBe(publicPassword);
  });

  it("does not open in development", () => {
    for (const { credentials } of people) {
      expect(JSON.stringify(credentials)).not.toContain(publicPassword);
    }
  });
});

// Only the public demonstration turns it off (keycloak/production.sh).
it("locks an account after too many wrong passwords", () => {
  expect(realm.bruteForceProtected).toBe("${PEDIMOVA_ACCOUNT_LOCK:true}");
  expect(realm.failureFactor).toBe(5);
});
