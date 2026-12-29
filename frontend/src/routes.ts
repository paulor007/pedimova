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
import { AppLayout } from "./layouts/AppLayout";
import { PublicLayout } from "./layouts/PublicLayout";
import { AppErrorPage } from "./pages/app/AppErrorPage";
import { AppNotFoundPage } from "./pages/app/AppNotFoundPage";
import { DashboardPage } from "./pages/app/dashboard/DashboardPage";
import {
  CustomerPage,
  NewCustomerPage,
} from "./pages/app/customers/CustomerPage";
import { CustomersPage } from "./pages/app/customers/CustomersPage";
import { EventPage } from "./pages/app/events/EventPage";
import { EventsPage } from "./pages/app/events/EventsPage";
import { InventoryPage } from "./pages/app/inventory/InventoryPage";
import { LabPage } from "./pages/app/lab/LabPage";
import { MonitoringPage } from "./pages/app/monitoring/MonitoringPage";
import { NewOrderPage } from "./pages/app/orders/NewOrderPage";
import { OrderPage } from "./pages/app/orders/OrderPage";
import { OrdersPage } from "./pages/app/orders/OrdersPage";
import { PaymentPage } from "./pages/app/payments/PaymentPage";
import { PaymentsPage } from "./pages/app/payments/PaymentsPage";
import { NewProductPage, ProductPage } from "./pages/app/products/ProductPage";
import { ProductsPage } from "./pages/app/products/ProductsPage";
import { AccessPage } from "./pages/AccessPage";
import { AuthPendingPage } from "./pages/AuthPendingPage";
import { DesignSystemPage } from "./pages/DesignSystemPage";
import { ErrorPage } from "./pages/ErrorPage";
import type { Permission } from "./domain/permissions";
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";

// Development-only tools: they never reach the production build.
const developmentRoutes: RouteObject[] = import.meta.env.DEV
  ? [{ path: "design-system", Component: DesignSystemPage }]
  : [];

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
 * Every route of the application. The browser router of main.tsx is made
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
    Component: AppLayout,
    ErrorBoundary: ErrorPage,
    HydrateFallback: renderNothing,
    loader: appLoader,
    children: [
      {
        // Errors of a screen render inside the layout, keeping the menu.
        ErrorBoundary: AppErrorPage,
        children: [
          {
            index: true,
            Component: DashboardPage,
            ...moduleScreen("dashboard"),
          },
          {
            path: "pedidos",
            Component: OrdersPage,
            ...moduleScreen("orders"),
          },
          {
            path: "pedidos/novo",
            Component: NewOrderPage,
            ...recordScreen("orders", "Novo pedido", "orders:create"),
          },
          {
            path: "pedidos/:numero",
            Component: OrderPage,
            ...recordScreen("orders", "Pedido"),
          },
          {
            path: "clientes",
            Component: CustomersPage,
            ...moduleScreen("customers"),
          },
          {
            path: "clientes/novo",
            Component: NewCustomerPage,
            ...recordScreen("customers", "Novo cliente", "customers:manage"),
          },
          {
            path: "clientes/:id",
            Component: CustomerPage,
            ...recordScreen("customers", "Cliente"),
          },
          {
            path: "produtos",
            Component: ProductsPage,
            ...moduleScreen("products"),
          },
          {
            path: "produtos/novo",
            Component: NewProductPage,
            ...recordScreen("products", "Novo produto", "products:manage"),
          },
          {
            path: "produtos/:id",
            Component: ProductPage,
            ...recordScreen("products", "Produto"),
          },
          {
            path: "estoque",
            Component: InventoryPage,
            ...moduleScreen("inventory"),
          },
          {
            path: "pagamentos",
            Component: PaymentsPage,
            ...moduleScreen("payments"),
          },
          {
            path: "pagamentos/:id",
            Component: PaymentPage,
            ...recordScreen("payments", "Pagamento"),
          },
          {
            path: "eventos",
            Component: EventsPage,
            ...moduleScreen("events"),
          },
          {
            path: "eventos/:id",
            Component: EventPage,
            ...recordScreen("events", "Evento"),
          },
          {
            path: "monitoramento",
            Component: MonitoringPage,
            ...moduleScreen("monitoring"),
          },
          {
            path: "laboratorio",
            Component: LabPage,
            ...moduleScreen("lab"),
          },
          {
            path: "*",
            Component: AppNotFoundPage,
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
