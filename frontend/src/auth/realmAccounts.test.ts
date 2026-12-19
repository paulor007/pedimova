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
