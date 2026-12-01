import { fetchPackages, getCachedPackages } from "./packageService";
import { fetchAppSettings, getCachedAppSettings } from "./databaseService";
import { buildYatraSystemPrompt, parseValidPlannerJson } from "../../shared/yatraBrain.js";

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

// Offline safety net only when server/network is unreachable
const OFFLINE_KB = [
  {
    keywords: ["ayodhya", "ram mandir", "ram lalla"],
    reply: `Jai Shri Ram! 🙏 Ayodhya Ram Mandir darshan subah **6:30 AM – 12:00 PM** aur **2:00 PM – 10:00 PM** khula rehta hai. Shringar & Sandhya Aarti passes official trust portal se online milte hain.\n\nAap kis shahar se aur kitne yatriyon ke saath yatra plan kar rahe hain?`,
    chips: ["2D/1N Ayodhya Plan", "Senior Citizen Wheelchair", "Ayodhya + Kashi Combo", "View Ready Packages"],
  },
  {
    keywords: ["kedarnath", "chardham", "badri", "gangotri", "yamunotri"],
    reply: `Har Har Mahadev! 🙏 Himalayan dhams (Kedarnath / Char Dham) May se early November tak khule rehte hain aur sardi me kapat band hote hain (winter darshan Ukhimath Omkareshwar Mandir me hota hai).\n\nAap kis mahine me yatra plan kar rahe hain aur kya saath me senior citizens hain?`,
    chips: ["Kapat Open Status", "Ukhimath Winter Darshan", "Helicopter & Palki Cost", "Winter Alternative Dhams"],
  },
  {
    keywords: ["vaishno", "mata", "katra", "bhawan"],
    reply: `Jai Mata Di! 🙏 Mata Vaishno Devi darshan saal bhar khula rehta hai. Katra pahunch kar **RFID Yatra Parchi** lena zaroori hai — Tarakote Marg aur Ardhkuwari se Battery Car/Chopper suvidha mil jati hai.\n\nAap kab aur kahan se Katra aane ka plan bana rahe hain?`,
    chips: ["4D/3N Vaishno Devi Plan", "Helicopter Ticket Info", "Senior Citizen Care", "View Ready Packages"],
  },
  {
    keywords: ["kashi", "varanasi", "vishwanath", "tirupati", "balaji"],
    reply: `Namaste! 🙏 Kashi Vishwanath Corridor, Dashashwamedh Ganga Aarti aur Tirupati SED (₹300 pass) yatra poora saal smoothly plan ki ja sakti hai.\n\nApna **Departure City, Dates aur Group Size** batayein, main aapka complete day-by-day plan aur 3-tier budget taiyar karta hoon!`,
    chips: ["Kashi + Ayodhya 4D Plan", "Tirupati Budget Plan", "3-Tier Cost Compare", "View Ready Packages"],
  },
];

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
            nextChips: ["Plan Ayodhya Trip", "Check Kapat Status", "View Ready Packages"],
            capturedLead: null,
            source: data.model || "gemini",
          };
        }
      }
    }
  } catch (err) {
    console.warn("Planner proxy fallback triggered:", err?.message || err);
  }

  // Fallback offline logic (strictly key-free)
  const lower = userMessage.toLowerCase();
  const outOfDomainKeywords = ["python", "javascript", "code", "cricket", "movie", "politics", "recipe", "bitcoin", "stock"];
  if (outOfDomainKeywords.some((k) => lower.includes(k))) {
    return {
      reply:
        "Kshama kijiye, main sirf Bharat ki Teerth Yatra aur mandir darshan trip planning mein sahayata karta hoon. Kripya apni yatra se juda sawaal poochhein! 🙏",
      tripPlan: null,
      nextChips: ["Ayodhya Trip Plan", "Vaishno Devi Plan", "View Ready Packages"],
      capturedLead: null,
      source: "offline",
    };
  }

  for (const item of OFFLINE_KB) {
    if (item.keywords.some((k) => lower.includes(k))) {
      return {
        reply: item.reply,
        tripPlan: null,
        nextChips: item.chips,
        capturedLead: null,
        source: "offline",
      };
    }
  }

  return {
    reply:
      "Namaste! 🙏 Main **Yatra Saathi AI Trip Planner** hoon. Apni destination, shahar, dates aur kitne log saath hain — yeh batayein, main aapke liye live day-by-day itinerary aur 3-tier budget taiyar karta hoon!",
    tripPlan: null,
    nextChips: ["4D Ayodhya & Kashi Plan", "Kedarnath Kapat Check", "Senior Care Yatra", "View Ready Packages"],
    capturedLead: null,
    source: "offline",
  };
}
