import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type ProxyOptions } from "vite";

/*
 * The screens call the API at /api, on the address they were served from,
 * and the development server passes each call on to the service: no
 * address of a service inside the code, and no CORS. PEDIMOVA_API_TARGET
 * changes where the calls go; until the gateway (E1.8), the masterdata
 * service answers on 8081 and its routes have no /api in front.
 */
const api: ProxyOptions = {
  target: process.env.PEDIMOVA_API_TARGET || "http://127.0.0.1:8081",
  rewrite: (path) => path.replace(/^\/api(?=\/|$)/, ""),
};

/*
 * The identity provider sends the browser back only to the address it knows
 * (http://localhost:5173 in compose.yaml): on a busy port the server stops
 * instead of moving to another one, where no sign-in could finish.
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { "/api": api }, strictPort: true },
  preview: { proxy: { "/api": api }, strictPort: true },
});
