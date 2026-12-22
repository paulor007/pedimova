import { expect, it } from "vitest";

import { authConfig } from "./authConfig";

it("uses the realm of compose.yaml when the build names none", () => {
  expect(authConfig({}, "http://localhost:5173")).toEqual({
    authority: "http://localhost:8180/realms/pedimova",
    clientId: "pedimova-web",
    appOrigin: "http://localhost:5173",
  });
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
