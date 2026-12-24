import { useState } from "react";
import {
  createMemoryRouter,
  Form,
  Link,
  Outlet,
  RouterProvider,
} from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { SESSION_END } from "../../../auth/sessionEnd";
import { UnsavedChangesDialog } from "./UnsavedChangesDialog";

/** Ends the save of the form: the test says when, not a clock. */
let endSave = () => {};

/** A form that the test changes and saves, with the question on it. */
function EditorScreen() {
  const [dirty, setDirty] = useState(false);

  return (
    <>
      <h1>Formulário</h1>
      <button type="button" onClick={() => setDirty(true)}>
        Mudar
      </button>
      {/* As a save that ends while the question is open */}
      <button
        type="button"
        onClick={() => {
          endSave = () => setDirty(false);
        }}
      >
        Salvar
      </button>
      <UnsavedChangesDialog dirty={dirty} />
    </>
  );
}

const signOut = vi.fn(() => null);

/** The form with a menu around it, opened after the list. */
async function openEditor() {
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: (
          <>
            <nav>
              <Link to="/painel">Painel</Link>
              <Link to="#conteudo">Ir para o conteúdo</Link>
              <Form method="post" action="/sair">
                <button type="submit">Sair</button>
              </Form>
            </nav>
            <Outlet />
          </>
        ),
        children: [
          { path: "lista", element: <h1>Lista</h1> },
          { path: "editar", element: <EditorScreen /> },
          { path: "painel", element: <h1>Tela do painel</h1> },
          { path: "entrar", element: <h1>Acesso</h1> },
          { path: "sair", action: signOut, element: <h1>Saiu</h1> },
        ],
      },
    ],
    { initialEntries: ["/lista", "/editar"] },
  );
  await render(<RouterProvider router={router} />);
  return router;
}

const heading = (name: string) => page.getByRole("heading", { name });
const press = (name: string) =>
  userEvent.click(page.getByRole("button", { name, exact: true }));
const question = () =>
  page.getByRole("dialog", { name: "Sair sem salvar as alterações?" });

beforeEach(() => {
  signOut.mockClear();
});

describe("leaving a form with unsaved changes", () => {
  it("asks nothing when nothing changed", async () => {
    await openEditor();

    await userEvent.click(page.getByRole("link", { name: "Painel" }));

    await expect.element(heading("Tela do painel")).toBeVisible();
  });

  it("asks before going by the menu, and stays on the form", async () => {
    const router = await openEditor();
    await press("Mudar");

    // By the keyboard: Safari gives no focus to a link that is clicked.
    const link = page.getByRole("link", { name: "Painel" });
    (link.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(question()).toBeVisible();
    await press("Continuar editando");

    await expect.element(question()).not.toBeInTheDocument();
    await expect.element(heading("Formulário")).toBeVisible();
    expect(router.state.location.pathname).toBe("/editar");
    // The question returns the focus to where the person was.
    await expect.element(link).toHaveFocus();
  });

  it("goes where the person asked, when they accept to lose the changes", async () => {
    await openEditor();
    await press("Mudar");

    await userEvent.click(page.getByRole("link", { name: "Painel" }));
    await press("Sair sem salvar");

    await expect.element(heading("Tela do painel")).toBeVisible();
    await expect.element(question()).not.toBeInTheDocument();
  });

  it("asks at Back too, and Escape stays", async () => {
    const router = await openEditor();
    await press("Mudar");

    void router.navigate(-1);
    await expect.element(question()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(question()).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/editar");

    void router.navigate(-1);
    await press("Sair sem salvar");
    await expect.element(heading("Lista")).toBeVisible();
  });

  it("asks at Sair, and only then ends the session", async () => {
    await openEditor();
    await press("Mudar");

    await press("Sair");
    await expect.element(question()).toBeVisible();
    expect(signOut).not.toHaveBeenCalled();

    await press("Sair sem salvar");
    await expect.element(heading("Saiu")).toBeVisible();
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("asks nothing for a link inside the page", async () => {
    const router = await openEditor();
    await press("Mudar");

    await userEvent.click(
      page.getByRole("link", { name: "Ir para o conteúdo" }),
    );

    await expect.poll(() => router.state.location.hash).toBe("#conteudo");
    await expect.element(question()).not.toBeInTheDocument();
  });

  it("goes on by itself when a save ends with the question open", async () => {
    await openEditor();
    await press("Mudar");
    await press("Salvar");

    await userEvent.click(page.getByRole("link", { name: "Painel" }));
    await expect.element(question()).toBeVisible();
    endSave();

    await expect.element(heading("Tela do painel")).toBeVisible();
  });
});

describe("the end of the session, over unsaved changes", () => {
  const end = (router: Awaited<ReturnType<typeof openEditor>>) =>
    router.navigate("/entrar?sessao=inativa", {
      replace: true,
      state: SESSION_END,
    });

  it("does not wait for an answer", async () => {
    const router = await openEditor();
    await press("Mudar");

    await end(router);

    await expect.element(heading("Acesso")).toBeVisible();
    await expect.element(heading("Formulário")).not.toBeInTheDocument();
    await expect.element(question()).not.toBeInTheDocument();
  });

  it("takes the question away when it is already open", async () => {
    const router = await openEditor();
    await press("Mudar");
    await userEvent.click(page.getByRole("link", { name: "Painel" }));
    await expect.element(question()).toBeVisible();

    await end(router);

    await expect.element(heading("Acesso")).toBeVisible();
    await expect.element(question()).not.toBeInTheDocument();
  });
});
