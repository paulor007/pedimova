import { expect, it } from "vitest";

import { authConfig } from "./authConfig";

it("uses the realm of compose.yaml when the build names none", () => {
  expect(authConfig({}, "http://localhost:5173")).toEqual({
    authority: "http://localhost:8180/realms/pedimova",
    clientId: "pedimova-web",
    appOrigin: "http://localhost:5173",
  });
});

it("finds the realm at the address of the screens when the build names a path", () => {
  const env = { VITE_AUTH_AUTHORITY: "/realms/pedimova" };

  expect(authConfig(env, "https://pedimova.example.com").authority).toBe(
    "https://pedimova.example.com/realms/pedimova",
  );
  expect(authConfig(env, "https://pedimova.localhost").authority).toBe(
    "https://pedimova.localhost/realms/pedimova",
  );
});

it("uses the realm and the client the build names", () => {
  expect(
    authConfig(
      {
        VITE_AUTH_AUTHORITY: " https://auth.example.com/realms/pedimova/ ",
        VITE_AUTH_CLIENT_ID: "pedimova-web-prod",
      },
      "https://app.example.com",
    ),
  ).toEqual({
    authority: "https://auth.example.com/realms/pedimova",
    clientId: "pedimova-web-prod",
    appOrigin: "https://app.example.com",
  });
});
