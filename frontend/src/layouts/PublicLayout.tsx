import { ArrowLeft } from "lucide-react";
import { Link, Outlet, ScrollRestoration, useMatch } from "react-router";
import { Logo } from "../components/brand/Logo";
import { HeaderNav } from "../components/site/HeaderNav";
import { MobileMenu } from "../components/site/MobileMenu";
import { ButtonLink } from "../components/ui/ButtonLink";
import { ExternalLink } from "../components/ui/ExternalLink";
import { PageAnnouncer } from "../components/ui/PageAnnouncer";
import { SkipLink } from "../components/ui/SkipLink";
import { BRAND, REPOSITORY_URL } from "../config/brand";
import { scrollKeyOf } from "../lib/scrollKey";

const CURRENT_YEAR = new Date().getFullYear();

export function PublicLayout() {
  const isAccessPage = useMatch("/entrar") !== null;
  const isHomePage = useMatch("/") !== null;

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink targetId="conteudo" />
      <PageAnnouncer
        title={
          isHomePage
            ? "Página inicial"
            : isAccessPage
              ? "Acessar Plataforma"
              : "Página não encontrada"
        }
      />

      <header className="sticky top-0 z-10 border-b border-line bg-canvas">
        <div className="page-container flex h-16 items-center justify-between gap-2 sm:gap-4">
          <Link
            to="/"
            aria-label={`${BRAND.name}, página inicial`}
            className="inline-flex min-h-11 shrink-0 items-center rounded-control"
          >
            <Logo />
          </Link>

          {isAccessPage ? (
            <ButtonLink
              to="/"
              variant="secondary"
              className="shrink-0 whitespace-nowrap"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Voltar ao início
            </ButtonLink>
          ) : isHomePage ? (
            <div className="flex items-center gap-3">
              <HeaderNav />

              <div className="hidden sm:block">
                <ButtonLink to="/entrar" className="shrink-0 whitespace-nowrap">
                  Acessar Plataforma
                </ButtonLink>
              </div>

              <MobileMenu />
            </div>
          ) : (
            <div className="hidden sm:block">
              <ButtonLink
                to="/"
                variant="secondary"
                className="shrink-0 whitespace-nowrap"
              >
                Voltar ao início
              </ButtonLink>
            </div>
          )}
        </div>
      </header>

      <main id="conteudo" tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>

      <footer className="border-t border-line">
        <div className="page-container flex flex-col gap-6 py-8 text-sm text-fg-muted sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Logo />
            <p className="mt-2">
              Gestão de pedidos, estoque e pagamentos em uma só plataforma.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:items-end">
            <p>
              <ExternalLink href={REPOSITORY_URL}>
                Código e arquitetura no GitHub
              </ExternalLink>
            </p>
            <p>
              © {CURRENT_YEAR} {BRAND.name}
            </p>
          </div>
        </div>
      </footer>

      <ScrollRestoration getKey={scrollKeyOf} />
    </div>
  );
}
