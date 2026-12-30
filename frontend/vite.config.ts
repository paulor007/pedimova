import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, type ProxyOptions } from "vite";

/*
 * The screens call the API at /api, on the address they were served from,
 * and the development server passes each call on to the gateway, as nginx
 * does in the container (nginx.conf): no address of a service inside the
 * code, and no CORS. PEDIMOVA_API_TARGET names another gateway.
 */
const api: ProxyOptions = {
  target: process.env.PEDIMOVA_API_TARGET || "http://127.0.0.1:8080",
};

/*
 * The first script of the page asks for the rest of the application, and the
 * styles for the font. The page names both at once in the build, so that they
 * come together instead of one after the other.
 */
const preload: Plugin = {
  name: "pedimova-preload",
  transformIndexHtml: {
    order: "post",
    handler(html, { bundle = {} }) {
      const files = Object.values(bundle);
      const start = files.find(
        (file) => file.type === "chunk" && file.name === "start",
      );
      const scripts =
        start?.type === "chunk" ? [start.fileName, ...start.imports] : [];
      const fonts = files
        .map(({ fileName }) => fileName)
        .filter((name) => name.includes("space-grotesk-latin-wght"));

      return [
        ...scripts
          .filter((name) => !html.includes(name))
          .map((name) => ({ rel: "modulepreload", href: `/${name}` })),
        ...fonts.map((name) => ({
          rel: "preload",
          as: "font",
          type: "font/woff2",
          href: `/${name}`,
        })),
      ].map((attrs) => ({
        tag: "link",
        attrs: { ...attrs, crossorigin: true },
        injectTo: "head",
      }));
    },
  },
};

/*
 * The identity provider sends the browser back only to the address it knows
 * (http://localhost:5173 in compose.yaml): on a busy port the server stops
 * instead of moving to another one, where no sign-in could finish.
 */
export default defineConfig({
  plugins: [react(), tailwindcss(), preload],
  server: { proxy: { "/api": api }, strictPort: true },
  preview: { proxy: { "/api": api }, strictPort: true },
});
