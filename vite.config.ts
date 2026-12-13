import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, type Plugin } from "vite";

/** Dev-only popup document for live-preview sign-in. See `popup.server.ts`. */
function authPopupPlugin(): Plugin {
  return {
    name: "auth-popup",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? "";
        if (!url.startsWith("/auth/popup")) {
          next();
          return;
        }
        try {
          const mod = (await server.ssrLoadModule("/src/lib/auth/popup.server.ts")) as {
            handleAuthPopupRequest: (request: Request) => Promise<Response>;
          };
          const host = req.headers.host ?? "localhost:8080";
          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (value === undefined) continue;
            headers.set(key, Array.isArray(value) ? value.join(", ") : value);
          }
          const request = new Request(`http://${host}${url}`, { method: req.method, headers });
          const response = await mod.handleAuthPopupRequest(request);
          res.statusCode = response.status;
          response.headers.forEach((value, key) => {
            if (key.toLowerCase() === "set-cookie") return;
            res.setHeader(key, value);
          });
          const cookies =
            typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
          if (cookies.length > 0) res.setHeader("set-cookie", cookies);
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

/** Apply `migrations/*.sql` to the local PGLite database when `npm run dev` starts. */
function dbReadyPlugin(): Plugin {
  return {
    name: "db-ready",
    configureServer(server) {
      return async () => {
        const mod = (await server.ssrLoadModule("/src/lib/db.ts")) as {
          ensureDbReady: () => Promise<void>;
        };
        await mod.ensureDbReady();
      };
    },
  };
}

export default defineConfig({
  server: { port: 8080, host: true },
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwindcss(),
    tanstackStart({ srcDirectory: "src" }),
    viteReact(),
    nitro(),
    authPopupPlugin(),
    dbReadyPlugin(),
  ],
});
