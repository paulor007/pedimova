import { redirect, type RouteObject } from "react-router";
import {
  APP_ROUTE_ID,
  accessAction,
  accessLoader,
  appLoader,
  requirePermission,
  signInReturnLoader,
  signOutAction,
  signOutReturnLoader,
} from "./auth/authRoutes";
import { SIGN_IN_RETURN_PATH, SIGN_OUT_RETURN_PATH } from "./auth/authConfig";
import {
  APP_NAVIGATION_ITEM,
  type AppModuleId,
} from "./components/app/appNavigation";
import type { AppRouteHandle } from "./components/app/appRouteHandle";
import { PublicLayout } from "./layouts/PublicLayout";
import { AccessPage } from "./pages/AccessPage";
import { AuthPendingPage } from "./pages/AuthPendingPage";
import { ErrorPage } from "./pages/ErrorPage";
import type { Permission } from "./domain/permissions";
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";

// Development-only tools: they never reach the production build.
const developmentRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: "design-system",
        lazy: async () => ({
          Component: (await import("./pages/DesignSystemPage"))
            .DesignSystemPage,
        }),
      },
    ]
  : [];

/**
 * A screen of the internal area. All of them come in one file, which the
 * public pages do not wait for: the first screen brings the others, and going
 * from one to another asks for nothing else.
 */
function internal(name: keyof typeof import("./screens")) {
  return async () => ({ Component: (await import("./screens"))[name] });
}

/**
 * Access check and title of a module screen, both read from its menu item,
 * so the menu and the address bar always agree on who may open it.
 */
function moduleScreen(id: AppModuleId) {
  const item = APP_NAVIGATION_ITEM[id];
  const handle: AppRouteHandle = { title: item.label, module: id };

  return {
    loader: requirePermission(item.permission),
    handle,
  };
}

/**
 * A screen inside a module, such as the form of one product: the access
 * of the module, or a stricter one, and a title of its own.
 */
function recordScreen(
  id: AppModuleId,
  title: string,
  permission: Permission = APP_NAVIGATION_ITEM[id].permission,
) {
  const handle: AppRouteHandle = { title, module: id };

  return {
    loader: requirePermission(permission),
    handle,
  };
}

// The first load may wait for the identity provider; nothing shows meanwhile.
function renderNothing() {
  return null;
}

/**
 * Every route of the application. The browser router of start.tsx is made
 * from them, and the tests of the screens open them in a memory router.
 */
export const routes: RouteObject[] = [
  {
    path: "/",
    Component: PublicLayout,
    ErrorBoundary: ErrorPage,
    HydrateFallback: renderNothing,
    children: [
      { index: true, Component: HomePage },
      {
        path: "entrar",
        Component: AccessPage,
        loader: accessLoader,
        action: accessAction,
      },
      {
        // The login page sends the visitor back here with a code.
        path: SIGN_IN_RETURN_PATH.slice(1),
        Component: AuthPendingPage,
        loader: signInReturnLoader,
      },
      {
        // The identity provider sends the visitor back here after leaving.
        path: SIGN_OUT_RETURN_PATH.slice(1),
        Component: AuthPendingPage,
        loader: signOutReturnLoader,
      },
      ...developmentRoutes,
      { path: "*", Component: NotFoundPage },
    ],
  },
  {
    id: APP_ROUTE_ID,
    path: "/app",
    lazy: internal("AppLayout"),
    ErrorBoundary: ErrorPage,
    HydrateFallback: renderNothing,
    loader: appLoader,
    children: [
      {
        // Errors of a screen render inside the layout, keeping the menu.
        lazy: async () => ({
          ErrorBoundary: (await import("./screens")).AppErrorPage,
        }),
        children: [
          {
            index: true,
            lazy: internal("DashboardPage"),
            ...moduleScreen("dashboard"),
          },
          {
            path: "pedidos",
            lazy: internal("OrdersPage"),
            ...moduleScreen("orders"),
          },
          {
            path: "pedidos/novo",
            lazy: internal("NewOrderPage"),
            ...recordScreen("orders", "Novo pedido", "orders:create"),
          },
          {
            path: "pedidos/:numero",
            lazy: internal("OrderPage"),
            ...recordScreen("orders", "Pedido"),
          },
          {
            path: "clientes",
            lazy: internal("CustomersPage"),
            ...moduleScreen("customers"),
          },
          {
            path: "clientes/novo",
            lazy: internal("NewCustomerPage"),
            ...recordScreen("customers", "Novo cliente", "customers:manage"),
          },
          {
            path: "clientes/:id",
            lazy: internal("CustomerPage"),
            ...recordScreen("customers", "Cliente"),
          },
          {
            path: "produtos",
            lazy: internal("ProductsPage"),
            ...moduleScreen("products"),
          },
          {
            path: "produtos/novo",
            lazy: internal("NewProductPage"),
            ...recordScreen("products", "Novo produto", "products:manage"),
          },
          {
            path: "produtos/:id",
            lazy: internal("ProductPage"),
            ...recordScreen("products", "Produto"),
          },
          {
            path: "estoque",
            lazy: internal("InventoryPage"),
            ...moduleScreen("inventory"),
          },
          {
            path: "pagamentos",
            lazy: internal("PaymentsPage"),
            ...moduleScreen("payments"),
          },
          {
            path: "pagamentos/:id",
            lazy: internal("PaymentPage"),
            ...recordScreen("payments", "Pagamento"),
          },
          {
            path: "eventos",
            lazy: internal("EventsPage"),
            ...moduleScreen("events"),
          },
          {
            path: "eventos/:id",
            lazy: internal("EventPage"),
            ...recordScreen("events", "Evento"),
          },
          {
            path: "monitoramento",
            lazy: internal("MonitoringPage"),
            ...moduleScreen("monitoring"),
          },
          {
            path: "laboratorio",
            lazy: internal("LabPage"),
            ...moduleScreen("lab"),
          },
          {
            path: "*",
            lazy: internal("AppNotFoundPage"),
            handle: { title: "Página não encontrada" } satisfies AppRouteHandle,
          },
        ],
      },
    ],
  },
  {
    // Action only: the Sair button posts here. A typed address goes home.
    path: "/sair",
    loader: () => redirect("/"),
    action: signOutAction,
  },
];
