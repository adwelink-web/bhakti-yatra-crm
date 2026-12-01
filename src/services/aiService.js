import { fetchPackages, getCachedPackages } from "./packageService";
import { fetchAppSettings, getCachedAppSettings } from "./databaseService";
import {
  buildOfflineFallbackReply,
  buildYatraSystemPrompt,
  parseValidPlannerJson,
} from "../../shared/yatraBrain.js";

/**
 * ============================================================================
 * YATRA SAATHI — AUTONOMOUS AI PILGRIMAGE TRIP PLANNER ENGINE
 * Features:
 * - Zero hardcoded keys (routes exclusively through /api/planner proxy)
 * - Live Supabase Packages & Agency Settings sync
 * - Real-time date, Temple Kapat & Seasonal Crowd Intelligence
 * - Structured JSON planning output: conversational reply + interactive
 *   day-by-day Trip Plan Card + 3-Tier Budget + contextual next-step chips
 *   + continuous CRM lead memory extraction
 * ============================================================================
 */

export function buildPlannerSystemPrompt(tripContext = {}, liveData = {}) {
  const settings = liveData.appSettings || getCachedAppSettings();
  const packagesList = Array.isArray(liveData.packagesList)
    ? liveData.packagesList
    : getCachedPackages();

  return buildYatraSystemPrompt({
    tripContext,
    tone: settings.ai_tone || "bhakt",
    agencyInfo: {
      name: settings.agency_name,
      departureCity: settings.departure_city,
      timings: settings.helpline_timings,
    },
    packagesList,
    channel: "web",
  });
}

export async function askYatraPlanner(userMessage, conversationHistory = [], tripContext = {}) {
  const formattedHistory = conversationHistory
    .filter((msg) => msg.type === "user" || msg.type === "bot")
    .slice(-12)
    .map((msg) => ({
      role: msg.type === "user" ? "user" : "model",
      parts: [{ text: msg.text }],
    }));

  const contents = [
    ...formattedHistory,
    { role: "user", parts: [{ text: userMessage }] },
  ];

  let liveData = {};
  try {
    const [packagesList, appSettings] = await Promise.all([fetchPackages(), fetchAppSettings()]);
    liveData = { packagesList, appSettings };
  } catch {
    // use cached data cleanly
  }

  try {
    const response = await fetch("/api/planner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemPrompt: buildPlannerSystemPrompt(tripContext, liveData),
        contents,
      }),
      signal: AbortSignal.timeout(22000),
    });

    if (response.ok) {
      const data = await response.json();
      if (data.ok && data.text) {
        const parsed = parseValidPlannerJson(data.text);
        if (parsed && parsed.reply) {
          return {
            reply: parsed.reply,
            tripPlan: parsed.tripPlan && parsed.tripPlan.ready ? parsed.tripPlan : null,
            nextChips: Array.isArray(parsed.nextChips) && parsed.nextChips.length > 0
              ? parsed.nextChips.slice(0, 4)
              : ["Customize Budget", "Add Senior Care", "View Ready Packages"],
            capturedLead: parsed.capturedLead || null,
            source: data.model || "gemini",
          };
        }
        // Guard against ever exposing raw/truncated JSON text in chat UI
        if (!data.text.trim().startsWith("{") && !/"reply"\s*:/.test(data.text)) {
          return {
            reply: data.text,
            tripPlan: null,
            nextChips: ["Ayodhya Trip Plan", "Check Open Dates", "View Tour Packages"],
            capturedLead: null,
            source: data.model || "gemini",
          };
        }
      }
    }
  } catch (err) {
    console.warn("Planner proxy fallback triggered:", err?.message || err);
  }

  return buildOfflineFallbackReply(userMessage);
}
