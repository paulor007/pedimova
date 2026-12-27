import { describe, expect, it } from "vitest";

import { isUserProfile } from "../domain/userProfile";
import realm from "../../../keycloak/realm/pedimova-realm.json";

// Each account has exactly one of the four profiles (ADR 0014). The screens
// and the API refuse an account with more; this keeps the accounts of the
// realm file inside the rule before anyone tries to enter with them.
describe("the accounts of the realm", () => {
  it.each(realm.users.map((user) => [user.username, user.realmRoles]))(
    "%s has exactly one profile",
    (_username, roles) => {
      expect(roles.filter(isUserProfile)).toHaveLength(1);
    },
  );
});

// The API does not ask the provider about each token, so a copy of one is
// accepted until it expires: that has to come soon (ADR 0019).
it("gives access tokens of two minutes at most", () => {
  expect(realm.accessTokenLifespan).toBeLessThanOrEqual(120);
});
