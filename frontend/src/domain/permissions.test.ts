import { describe, expect, it } from "vitest";

import { can, type Permission } from "./permissions";
import { USER_PROFILES } from "./userProfile";

// The matrix of the functional specification (RF02), one row per permission
// and one column per profile, in the order of USER_PROFILES: Administrador,
// Atendente, Estoquista and Financeiro. The API keeps the same matrix for
// products and customers (AccessRules), with a test of its own.
const MATRIX: [Permission, string][] = [
  ["dashboard:view", "✓ ✓ ✓ ✓"],
  ["orders:view", "✓ ✓ ✓ ✓"],
  ["orders:create", "✓ ✓ – –"],
  ["orders:cancel-unpaid", "✓ ✓ – –"],
  ["orders:cancel-paid", "✓ – – ✓"],
  ["orders:fulfill", "✓ – ✓ –"],
  ["customers:view", "✓ ✓ – ✓"],
  ["customers:manage", "✓ ✓ – –"],
  ["customers:change-situation", "✓ – – –"],
  ["customers:delete", "✓ – – –"],
  ["products:view", "✓ ✓ ✓ ✓"],
  ["products:manage", "✓ – – –"],
  ["products:delete", "✓ – – –"],
  ["inventory:view", "✓ ✓ ✓ –"],
  ["inventory:adjust", "✓ – ✓ –"],
  ["payments:view", "✓ ✓ – ✓"],
  ["events:view", "✓ – – –"],
  ["events:manage", "✓ – – –"],
  ["monitoring:view", "✓ – – –"],
  ["lab:use", "✓ – – –"],
];

describe("the permission matrix", () => {
  it.each(MATRIX)("%s: %s", (permission, row) => {
    const marks = row.split(" ");

    expect(USER_PROFILES.filter((profile) => can(profile, permission))).toEqual(
      USER_PROFILES.filter((_profile, index) => marks[index] === "✓"),
    );
  });
});
