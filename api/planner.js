/**
 * Vercel Serverless Function: /api/planner
 * Proxies AI Trip Planner requests securely using server-side GEMINI_API_KEY
 * with multi-model resilience, per-model thinking configs, and strict JSON validation.
 */

const MODEL_CONFIGS = [
  { model: "gemini-3.5-flash", thinkingConfig: { thinkingBudget: 256 } },
  { model: "gemini-2.5-flash", thinkingConfig: { thinkingBudget: 512 } },
  { model: "gemini-4-hydrogen", thinkingConfig: { thinkingLevel: "low" } },
  { model: "gemini-3.1-flash-lite" },
];

function parseValidPlannerJson(rawText) {
  if (!rawText || typeof rawText !== "string") return null;
  const tryParse = (str) => {
    try {
      const obj = JSON.parse(str);
      if (obj && typeof obj.reply === "string" && obj.reply.trim().length > 2) {
        return obj;
      }
    } catch {
      return null;
    }
    return null;
  };

  const direct = tryParse(rawText.trim());
  if (direct) return direct;

  const match = rawText.match(/\{[\s\S]*\}/);
  if (match) return tryParse(match[0]);

  return null;
}

export async function runPlannerRequest(apiKey, body) {
  const { systemPrompt, contents, generationConfig } = body || {};

  if (!Array.isArray(contents) || contents.length === 0) {
    return { ok: false, status: 400, error: "Missing conversation contents" };
  }

  let lastStatus = 500;
  let lastErrorText = "";

  for (const cfg of MODEL_CONFIGS) {
    const modelGenConfig = {
      temperature: 0.55,
      maxOutputTokens: 2400,
      responseMimeType: "application/json",
      ...(cfg.thinkingConfig ? { thinkingConfig: cfg.thinkingConfig } : {}),
      ...(generationConfig || {}),
    };

    const payload = {
      systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
      contents,
      generationConfig: modelGenConfig,
    };

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10000),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const parts = data.candidates?.[0]?.content?.parts || [];
        const text = parts
          .filter((p) => !p.thought && typeof p.text === "string")
          .map((p) => p.text)
          .join("");

        const parsed = parseValidPlannerJson(text);
        if (parsed) {
          return {
            ok: true,
            model: cfg.model,
            text: JSON.stringify(parsed),
            parsed,
          };
        }

        const finishReason = data.candidates?.[0]?.finishReason;
        console.warn(
          `[api/planner] Model ${cfg.model} returned invalid/truncated JSON (finishReason=${finishReason}), trying fallback:`,
          text.slice(0, 120)
        );
        lastStatus = 502;
        lastErrorText = `Malformed response from ${cfg.model}`;
      } else {
        lastStatus = response.status;
        lastErrorText = await response.text();
        console.error(`[api/planner] Model ${cfg.model} returned ${response.status}:`, lastErrorText.slice(0, 260));
      }
    } catch (err) {
      console.error(`[api/planner] Network failure on ${cfg.model}:`, err?.message || err);
      lastErrorText = err?.message || "Network error";
    }
  }

  return { ok: false, status: lastStatus, error: lastErrorText || "All AI models unavailable" };
}

export async function POST(request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
    if (!apiKey || apiKey.trim().length < 10) {
      console.error("[api/planner] Missing GEMINI_API_KEY in server environment");
      return Response.json(
        { ok: false, error: "Server API key is not configured" },
        { status: 500 }
      );
    }

    const body = await request.json();
    const result = await runPlannerRequest(apiKey, body);

    if (!result.ok) {
      return Response.json(
        { ok: false, error: result.error },
        { status: result.status || 502 }
      );
    }

    return Response.json({
      ok: true,
      model: result.model,
      text: result.text,
    });
  } catch (err) {
    console.error("[api/planner] Unexpected error:", err);
    return Response.json(
      { ok: false, error: "Internal planner error" },
      { status: 500 }
    );
  }
}
