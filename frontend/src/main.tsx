import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";

import { ToastProvider } from "./components/ui/toast/ToastProvider";
import "./index.css";
import { router } from "./router";
import { browserServices } from "./services/platformServices";
import { ServicesContext } from "./services/servicesContext";

const services = browserServices();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ServicesContext value={services}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ServicesContext>
  </StrictMode>,
);
