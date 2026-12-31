import { describe, expect, it } from "vitest";

import { describeModuleAccess } from "./appModules";

describe("what a profile can do in an area, in a few words (RF02)", () => {
  it.each([
    ["ATTENDANT", "customers", "Ver, cadastrar e editar"],
    ["ATTENDANT", "orders", "Ver, criar e cancelar antes do pagamento"],
    ["STOCK_CLERK", "orders", "Ver e expedir"],
    ["ADMIN", "customers", "Tudo"],
    ["FINANCE", "inventory", "Sem acesso"],
  ] as const)("%s in %s: %s", (profile, area, words) => {
    expect(describeModuleAccess(profile, area)).toBe(words);
  });
});
