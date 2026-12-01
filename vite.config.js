import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { runPlannerRequest } from "./api/planner.js";

/**
 * Local Vite dev middleware sharing the exact same runPlannerRequest
 * engine used by the Vercel Serverless Function in production.
 */
function localPlannerMiddleware(apiKey) {
  return {
    name: "local-planner-api",
    configureServer(server) {
      server.middlewares.use("/api/planner", async (req, res, next) => {
        if (req.method !== "POST") return next();

        try {
          let raw = "";
          for await (const chunk of req) {
            raw += chunk;
          }
          const body = JSON.parse(raw || "{}");
          const activeKey = apiKey || process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;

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
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const geminiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || "";

  return {
    plugins: [react(), localPlannerMiddleware(geminiKey)],
  };
});
