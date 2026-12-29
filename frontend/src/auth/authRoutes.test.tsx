import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { createMemoryRouter, RouterProvider } from "react-router";
import { render } from "vitest-browser-react";

import { ToastProvider } from "../components/ui/toast/ToastProvider";
import { labApi } from "../pages/app/lab/fakeLab";
import { servicesWith } from "../pages/app/records/screenHarness";
import { routes } from "../routes";
import type { ProductService } from "../services/productService";
import { ServicesContext } from "../services/servicesContext";
import { configureAuth } from "./currentAuth";
import {
  allowed,
  fakeAuthClient,
  type FakeAuthOptions,
} from "./fakeAuthClient";

/*
 * Entering and leaving through the routes of the application, with an
 * identity provider that answers what each test says.
 */

function noProducts(): ProductService {
  const never = () => Promise.reject(new Error("not in this test"));
  return {
    list: vi.fn(async () => ({
      items: [],
      page: 1,
      pageCount: 1,
      first: 0,
      last: 0,
      total: 0,
    })),
    get: vi.fn(async () => null),
    create: never,
    update: never,
    activate: never,
    deactivate: never,
    delete: never,
  };
}

async function open(path: string, options: FakeAuthOptions = {}) {
  const auth = fakeAuthClient(options);
  configureAuth(auth);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  await render(
    <ServicesContext
      value={servicesWith({ products: noProducts(), lab: labApi().service })}
    >
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ServicesContext>,
  );
  return { auth, router };
}

function addressOf(router: ReturnType<typeof createMemoryRouter>) {
  const { pathname, search } = router.state.location;
  return decodeURIComponent(pathname + search);
}

describe("the internal area", () => {
  // After a reload, the session comes back from the identity provider.
  it("asks the identity provider for the session it keeps", async () => {
    const { auth } = await open("/app");

    await vi.waitFor(() => {
      expect(auth.sessionReads).toContainEqual({ restore: true });
    });
  });

  it("sends a visitor without a session to the access page", async () => {
    const { router } = await open("/app/produtos?status=ativos");

    await expect
      .element(
        page.getByText(
          "Entre com um perfil para abrir a página que você pediu.",
        ),
      )
      .toBeVisible();
    expect(addressOf(router)).toBe(
      "/entrar?destino=/app/produtos?status=ativos",
    );
  });

  it("tells that the session expired", async () => {
    const { router } = await open("/app/produtos", {
      session: { status: "expired" },
    });

    await expect
      .element(page.getByText("Sua sessão expirou. Entre de novo."))
      .toBeVisible();
    expect(addressOf(router)).toBe(
      "/entrar?destino=/app/produtos&sessao=expirada",
    );
  });

  // A reload or a new tab 30 minutes after the last interaction: the
  // session the provider may still keep is not restored (ADR 0015).
  it("tells that the session ended for lack of use", async () => {
    const { router } = await open("/app/produtos", {
      session: { status: "inactive" },
    });

    await expect
      .element(
        page.getByText(
          "Sua sessão terminou depois de 30 minutos sem uso. Entre de novo para continuar.",
        ),
      )
      .toBeVisible();
    expect(addressOf(router)).toBe(
      "/entrar?destino=/app/produtos&sessao=inativa",
    );
  });

  // The account lacks the profile in use, as when the profile kept in the
  // tab was changed by hand: the session ends, here and in the provider.
  it("ends a session whose account lacks the profile", async () => {
    const { auth, router } = await open("/app/produtos", {
      session: { status: "denied", profile: "ADMIN" },
    });

    await expect
      .element(
        page.getByText(
          "A conta usada não tem o perfil Administrador. Entre com o usuário desse perfil.",
        ),
      )
      .toBeVisible();
    expect(auth.signOuts).toEqual([{ reason: "denied", profile: "ADMIN" }]);
    expect(addressOf(router)).toBe("/entrar?acesso=negado&perfil=ADMIN");
  });

  it("opens to a session whose account has the profile", async () => {
    await open("/app/produtos", { session: allowed("STOCK_CLERK") });

    await expect
      .element(page.getByRole("heading", { level: 1, name: "Produtos" }))
      .toBeVisible();
  });
});

describe("the access page", () => {
  // It shows at once, also with the identity provider slow or down: it
  // does not ask, from a hidden frame, for the session the provider keeps.
  it("does not wait for the identity provider", async () => {
    const { auth } = await open("/entrar");

    await expect
      .element(page.getByRole("button", { name: "Entrar como Administrador" }))
      .toBeVisible();
    expect(auth.sessionReads).toEqual([{ restore: false }]);
  });

  it("asks for no password: the login page of the provider does", async () => {
    await open("/entrar");

    await expect
      .element(page.getByRole("button", { name: "Entrar como Administrador" }))
      .toBeVisible();
    expect(document.querySelector("input[type=password]")).toBeNull();
    expect(page.getByRole("textbox").elements()).toEqual([]);
  });

  it("sends the visitor to the login page of the profile chosen", async () => {
    const { auth } = await open("/entrar?destino=/app/clientes");

    await page.getByRole("button", { name: "Entrar como Atendente" }).click();

    await vi.waitFor(() => {
      expect(auth.signIns).toEqual([
        { profile: "ATTENDANT", returnPath: "/app/clientes" },
      ]);
    });
  });

  it("returns only to addresses of the internal area", async () => {
    const { auth } = await open("/entrar?destino=https://example.com/app");

    await page.getByRole("button", { name: "Entrar como Financeiro" }).click();

    await vi.waitFor(() => {
      expect(auth.signIns).toEqual([
        { profile: "FINANCE", returnPath: "/app" },
      ]);
    });
  });

  // No other way in when the identity provider is down.
  it("tells when the identity provider does not answer", async () => {
    await open("/entrar", { unavailable: true });

    await page.getByRole("button", { name: "Entrar como Estoquista" }).click();

    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "O serviço de acesso não respondeu. Tente de novo em instantes; sem ele, não há como entrar.",
      );
  });

  it("shows who is signed in", async () => {
    await open("/entrar", { session: allowed("FINANCE", "Carlos Mendes") });

    const banner = page.getByText(/Você já entrou como/);
    await expect.element(banner).toBeVisible();
    expect(banner.element().textContent).toMatch(
      /^Você já entrou como Financeiro \(Carlos Mendes\)\./,
    );
  });
});

describe("the return of the login page", () => {
  it("opens the address the visitor asked for", async () => {
    const { router } = await open("/entrar/retorno?code=abc&state=xyz", {
      signInResult: {
        check: allowed("ATTENDANT"),
        returnPath: "/app/produtos",
      },
    });

    await expect
      .element(page.getByRole("heading", { level: 1, name: "Produtos" }))
      .toBeVisible();
    expect(addressOf(router)).toBe("/app/produtos");
  });

  it("opens the internal area for an address outside it", async () => {
    const { router } = await open("/entrar/retorno?code=abc&state=xyz", {
      signInResult: {
        check: allowed("ADMIN"),
        returnPath: "//example.com/app",
      },
    });

    await vi.waitFor(() => {
      expect(addressOf(router)).toBe("/app");
    });
  });

  it("ends the session of an account without the profile chosen", async () => {
    const { auth, router } = await open("/entrar/retorno?code=abc&state=xyz", {
      signInResult: {
        check: { status: "denied", profile: "FINANCE" },
        returnPath: "/app",
      },
    });

    await expect
      .element(page.getByText(/não tem o perfil Financeiro/))
      .toBeVisible();
    expect(auth.signOuts).toEqual([{ reason: "denied", profile: "FINANCE" }]);
    expect(addressOf(router)).toBe("/entrar?acesso=negado&perfil=FINANCE");
  });

  it("refuses a return it cannot read", async () => {
    const { router } = await open("/entrar/retorno?code=forjado&state=outro", {
      signInResult: new Error("No matching state found in storage"),
    });

    await expect
      .element(
        page.getByText(
          "Não foi possível concluir a entrada. Escolha o perfil e tente de novo.",
        ),
      )
      .toBeVisible();
    expect(addressOf(router)).toBe("/entrar?entrada=falhou");
  });
});

describe("leaving", () => {
  it("ends the session in the identity provider", async () => {
    const { auth } = await open("/app/produtos", { session: allowed("ADMIN") });

    await page.getByRole("button", { name: "Sair" }).click();

    await vi.waitFor(() => {
      expect(auth.signOuts).toEqual([{ reason: "signed-out" }]);
    });
  });

  it("tells when only this browser could leave", async () => {
    const { router } = await open("/app/produtos", {
      session: allowed("ADMIN"),
      unavailable: true,
    });

    await page.getByRole("button", { name: "Sair" }).click();

    await expect
      .element(page.getByText(/Você saiu da plataforma neste navegador/))
      .toBeVisible();
    expect(addressOf(router)).toBe("/entrar?saida=parcial");
  });

  it("returns to the home page after leaving", async () => {
    const { router } = await open("/sair/retorno?state=abc");

    await vi.waitFor(() => {
      expect(addressOf(router)).toBe("/");
    });
  });

  // The end for lack of use passes through the provider and comes back to
  // the screen that was open, once the person enters again.
  it("tells why after the end for lack of use", async () => {
    const { router } = await open("/sair/retorno?state=abc", {
      signOutResult: {
        reason: "inactive",
        returnPath: "/app/clientes?pagina=2",
      },
    });

    await expect
      .element(page.getByText(/terminou depois de 30 minutos sem uso/))
      .toBeVisible();
    expect(addressOf(router)).toBe(
      "/entrar?destino=/app/clientes?pagina=2&sessao=inativa",
    );
  });

  it("returns only to the internal area after the end for lack of use", async () => {
    const { router } = await open("/sair/retorno?state=abc", {
      signOutResult: { reason: "inactive", returnPath: "https://example.com" },
    });

    await vi.waitFor(() => {
      expect(addressOf(router)).toBe("/entrar?destino=/app&sessao=inativa");
    });
  });

  it("tells why after a session that was denied", async () => {
    const { router } = await open("/sair/retorno?state=abc", {
      signOutResult: { reason: "denied", profile: "STOCK_CLERK" },
    });

    await expect
      .element(page.getByText(/não tem o perfil Estoquista/))
      .toBeVisible();
    expect(addressOf(router)).toBe("/entrar?acesso=negado&perfil=STOCK_CLERK");
  });
});
