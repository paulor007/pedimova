import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";

import { can, type Permission } from "../domain/permissions";
import {
  isUserProfile,
  USER_PROFILE,
  type UserProfile,
} from "../domain/userProfile";
import { auth } from "./currentAuth";
import type { Session } from "./session";

/*
 * Router side of the session: loaders check it before a screen renders, and
 * actions start and end it through the identity provider. The screens never
 * see a token. Hiding a screen here is for the person; the APIs refuse the
 * same requests on their own.
 */

/** Route id of the internal area; its loader data carries the session. */
export const APP_ROUTE_ID = "app";

const APP_HOME = "/app";

/** Query parameter that keeps the address a visitor was trying to open. */
const RETURN_PARAM = "destino";

/**
 * Keeps only addresses inside the internal area, so a crafted link such as
 * /entrar?destino=https://example.com cannot send the visitor off the site.
 */
export function safeReturnPath(value: unknown): string {
  if (typeof value !== "string") {
    return APP_HOME;
  }

  const isInternal =
    value === APP_HOME ||
    value.startsWith(`${APP_HOME}/`) ||
    value.startsWith(`${APP_HOME}?`);

  return isInternal ? value : APP_HOME;
}

/** The access page, telling that the account lacks the profile chosen. */
function deniedAddress(profile: UserProfile | null): string {
  const params = new URLSearchParams({ acesso: "negado" });

  if (profile !== null) {
    params.set("perfil", profile);
  }

  return `/entrar?${params}`;
}

// The loaders of a page run together; the session ends once.
let ending: Promise<void> | null = null;

/**
 * Ends the session of an account that does not have the profile in use, in
 * the identity provider too, then tells why on the access page.
 */
async function endDeniedSession(profile: UserProfile | null): Promise<never> {
  ending ??= auth()
    .signOut({ reason: "denied", profile })
    .catch(() => {
      // The provider does not answer: the session already ended in this tab.
    })
    .finally(() => {
      ending = null;
    });
  await ending;

  throw redirect(deniedAddress(profile));
}

/** Session of the visitor, or a redirect to the access page that comes back here. */
async function requireSession(request: Request): Promise<Session> {
  const check = await auth().currentSession();

  if (check?.status === "allowed") {
    return check.session;
  }

  if (check?.status === "denied") {
    return endDeniedSession(check.profile);
  }

  const url = new URL(request.url);
  const params = new URLSearchParams({
    [RETURN_PARAM]: url.pathname + url.search,
  });

  if (check?.status === "expired") {
    params.set("sessao", "expirada");
  }

  if (check?.status === "inactive") {
    params.set("sessao", "inativa");
  }

  throw redirect(`/entrar?${params}`);
}

export type AppLoaderData = { session: Session };

/** Internal area: every screen below it needs a session. */
export async function appLoader({
  request,
}: LoaderFunctionArgs): Promise<AppLoaderData> {
  return { session: await requireSession(request) };
}

/**
 * Loader of a screen that also checks the permission matrix. A profile
 * without the permission gets a 403, shown by the area's error page.
 */
export function requirePermission(permission: Permission) {
  return async ({ request }: LoaderFunctionArgs) => {
    const session = await requireSession(request);

    if (!can(session.profile, permission)) {
      throw data(null, { status: 403 });
    }

    return null;
  };
}

/** A message of the access page, after the visitor was sent there. */
export type AccessNotice = Readonly<{
  tone: "info" | "danger";
  text: string;
}>;

function noticeOf(params: URLSearchParams): AccessNotice | null {
  if (params.get("acesso") === "negado") {
    const profile = params.get("perfil");

    return {
      tone: "danger",
      text: isUserProfile(profile)
        ? `A conta usada não tem o perfil ${USER_PROFILE[profile].label}. Entre com o usuário desse perfil.`
        : "A conta usada precisa ter exatamente um perfil da plataforma. Fale com quem administra as contas.",
    };
  }

  if (params.get("entrada") === "falhou") {
    return {
      tone: "danger",
      text: "Não foi possível concluir a entrada. Escolha o perfil e tente de novo.",
    };
  }

  if (params.get("saida") === "parcial") {
    return {
      tone: "info",
      text: "Você saiu da plataforma neste navegador. O serviço de acesso não respondeu; a sessão nele termina sozinha depois de 30 minutos sem uso.",
    };
  }

  switch (params.get("sessao")) {
    case "expirada":
      return { tone: "info", text: "Sua sessão expirou. Entre de novo." };
    case "encerrada":
      return {
        tone: "info",
        text: "A sessão foi encerrada em outra aba. Entre de novo para continuar.",
      };
    case "inativa":
      return {
        tone: "info",
        text: "Sua sessão terminou depois de 30 minutos sem uso. Entre de novo para continuar.",
      };
    default:
      return null;
  }
}

export type AccessLoaderData = {
  /** Session already open in this tab, if any. */
  session: Session | null;
  /** Internal address to open after entering, when the visitor was sent here. */
  returnPath: string | null;
  notice: AccessNotice | null;
};

export async function accessLoader({
  request,
}: LoaderFunctionArgs): Promise<AccessLoaderData> {
  const params = new URL(request.url).searchParams;
  const requested = params.get(RETURN_PARAM);
  // Only the session the page has: the access page shows at once, without
  // waiting for the identity provider.
  const check = await auth().currentSession({ restore: false });

  return {
    session: check?.status === "allowed" ? check.session : null,
    returnPath: requested === null ? null : safeReturnPath(requested),
    notice: noticeOf(params),
  };
}

export type AccessActionData = { error: string };

/**
 * Sends the visitor to the login page of the profile of the button pressed.
 * The profile only chooses the page; the session takes the profiles of the
 * account that signs in.
 */
export async function accessAction({ request }: ActionFunctionArgs) {
  const form = await request.formData();
  const profile = form.get("profile");

  if (!isUserProfile(profile)) {
    return {
      error: "Escolha um dos perfis para entrar.",
    } satisfies AccessActionData;
  }

  try {
    await auth().signIn({
      profile,
      returnPath: safeReturnPath(form.get(RETURN_PARAM)),
    });
  } catch {
    return {
      error:
        "O serviço de acesso não respondeu. Tente de novo em instantes; sem ele, não há como entrar.",
    } satisfies AccessActionData;
  }

  // The browser is on its way to the login page; it only comes back here
  // through the Back button.
  return null;
}

/** The login page sent the visitor back with a code: the session starts. */
export async function signInReturnLoader({ request }: LoaderFunctionArgs) {
  let result;

  try {
    result = await auth().completeSignIn(request.url);
  } catch {
    // A stale or forged return, or an error of the provider.
    return redirect("/entrar?entrada=falhou");
  }

  switch (result.check.status) {
    case "allowed":
      return redirect(safeReturnPath(result.returnPath));
    case "denied":
      return endDeniedSession(result.check.profile);
    default:
      return redirect("/entrar?entrada=falhou");
  }
}

/** Leaves the platform, here and in the identity provider. */
export async function signOutAction() {
  try {
    await auth().signOut({ reason: "signed-out" });
  } catch {
    return redirect("/entrar?saida=parcial");
  }

  return null;
}

/** The identity provider ended its session and sent the visitor back. */
export async function signOutReturnLoader({ request }: LoaderFunctionArgs) {
  const state = await auth().completeSignOut(request.url);

  switch (state.reason) {
    case "denied":
      return redirect(deniedAddress(state.profile));
    case "inactive": {
      const params = new URLSearchParams({
        [RETURN_PARAM]: safeReturnPath(state.returnPath),
        sessao: "inativa",
      });
      return redirect(`/entrar?${params}`);
    }
    default:
      return redirect("/");
  }
}
