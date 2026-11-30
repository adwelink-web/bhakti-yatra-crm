/**
 * Vercel Serverless Function: /api/planner
 * Proxies AI Trip Planner requests securely using server-side GEMINI_API_KEY
 * so API credentials are never exposed in client bundles or network logs.
 */

const CANDIDATE_MODELS = ["gemini-2.5-flash", "gemini-4-hydrogen"];

export async function callGeminiPlanner(apiKey, payload) {
  let lastStatus = 500;
  let lastErrorText = "";

  for (const model of CANDIDATE_MODELS) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          return { ok: true, model, text };
        }
      } else {
        lastStatus = response.status;
        lastErrorText = await response.text();
        console.error(`[api/planner] Model ${model} returned ${response.status}:`, lastErrorText.slice(0, 300));
      }
    } catch (err) {
      console.error(`[api/planner] Network failure on ${model}:`, err?.message || err);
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
    const { systemPrompt, contents, generationConfig } = body || {};

    if (!Array.isArray(contents) || contents.length === 0) {
      return Response.json(
        { ok: false, error: "Missing conversation contents" },
        { status: 400 }
      );
    }

    const payload = {
      systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
      contents,
      generationConfig: {
        temperature: 0.55,
        maxOutputTokens: 2400,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingBudget: 512 },
        ...(generationConfig || {}),
      },
    };

    const result = await callGeminiPlanner(apiKey, payload);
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
