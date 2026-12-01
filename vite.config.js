import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { runPlannerRequest } from "./api/planner.js";
import { handleWhatsappGet, handleWhatsappPost } from "./api/whatsapp.js";
import { handleWhatsappConfigGet, handleWhatsappConfigPost } from "./api/whatsapp-config.js";
import { handleWhatsappSessionsGet, handleWhatsappSessionsPost } from "./api/whatsapp-sessions.js";

async function readNodeBody(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
  }
  return raw;
}

async function dispatchWebHandler(req, res, handler, env) {
  const fullUrl = `http://localhost${req.originalUrl || req.url || "/"}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers || {})) {
    if (typeof v === "string") headers.set(k, v);
  }

  const method = req.method || "GET";
  const body = method === "GET" || method === "HEAD" ? undefined : await readNodeBody(req);
  const webReq = new Request(fullUrl, { method, headers, body });
  const webRes = await handler(webReq, env);

  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  const text = await webRes.text();
  res.end(text);
}

/**
 * Local Vite dev middleware mirroring all Vercel Serverless /api/* functions.
 */
function localApiMiddleware(env) {
  return {
    name: "local-vercel-api-mirror",
    configureServer(server) {
      server.middlewares.use("/api/planner", async (req, res, next) => {
        if (req.method !== "POST") return next();
        try {
          const raw = await readNodeBody(req);
          const body = JSON.parse(raw || "{}");
          const activeKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY;

          if (!activeKey || activeKey.trim().length < 10) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ ok: false, error: "GEMINI_API_KEY missing in .env" }));
            return;
          }

          const result = await runPlannerRequest(activeKey, body);
          res.statusCode = result.ok ? 200 : result.status || 502;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify(
              result.ok
                ? { ok: true, model: result.model, text: result.text }
                : { ok: false, error: result.error }
            )
          );
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: false, error: err?.message || "Dev middleware error" }));
        }
      });

      const mountWebRoute = (routePath, getHandler, postHandler) => {
        server.middlewares.use(routePath, async (req, res, next) => {
          try {
            if (req.method === "GET" && getHandler) {
              return await dispatchWebHandler(req, res, getHandler, env);
            }
            if (req.method === "POST" && postHandler) {
              return await dispatchWebHandler(req, res, postHandler, env);
            }
            return next();
          } catch (err) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ ok: false, error: err?.message || "Local API error" }));
          }
        });
      };

      mountWebRoute("/api/whatsapp-config", handleWhatsappConfigGet, handleWhatsappConfigPost);
      mountWebRoute("/api/whatsapp-sessions", handleWhatsappSessionsGet, handleWhatsappSessionsPost);
      mountWebRoute("/api/whatsapp", handleWhatsappGet, handleWhatsappPost);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [react(), localApiMiddleware(env)],
  };
});
