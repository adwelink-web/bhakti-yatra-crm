import { fetchPackages } from "./packageService";

/**
 * ============================================================================
 * YATRA SAATHI — AUTONOMOUS AI PILGRIMAGE TRIP PLANNER ENGINE
 * Features:
 * - Zero hardcoded keys (routes exclusively through /api/planner proxy)
 * - Real-time date, Temple Kapat & Seasonal Crowd Intelligence
 * - Structured JSON planning output: conversational reply + interactive
 *   day-by-day Trip Plan Card + 3-Tier Budget + contextual next-step chips
 *   + continuous CRM lead memory extraction
 * ============================================================================
 */

function getTodayDateString() {
  return new Date().toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function buildPlannerSystemPrompt(tripContext = {}) {
  const todayStr = getTodayDateString();
  const currentMonth = new Date().getMonth() + 1; // 1..12
  const isCharDhamWinterClosed = currentMonth >= 11 || currentMonth <= 4;

  let toneDirective =
    "Natural, warm Hinglish with sincere devotional warmth (e.g. 'Jai Shri Ram', 'Har Har Mahadev', 'Namaste'). Sound like a smart, experienced personal pilgrimage planner — never robotic.";

  let agencyLine = "Agency Name: Bhakti Yatra Tours & Travels";
  let packagesBlock = "";

  try {
    const botRaw = localStorage.getItem("yatra_bot_settings");
    if (botRaw) {
      const bot = JSON.parse(botRaw);
      if (bot.tone === "advisor") {
        toneDirective =
          "Structured, courteous senior pilgrimage travel planner focusing crisply on routing, logistics, darshan passes, and comfortable stays.";
      } else if (bot.tone === "concise") {
        toneDirective =
          "Ultra-crisp, practical, decision-ready Hinglish with concise timing, cost, and action points.";
      }
    }

    const agencyRaw = localStorage.getItem("yatra_agency_info");
    if (agencyRaw) {
      const agency = JSON.parse(agencyRaw);
      if (agency.name) {
        agencyLine = `Agency Name: ${agency.name}${agency.departureCity ? ` | Hubs: ${agency.departureCity}` : ""}${agency.timings ? ` | Helpline: ${agency.timings}` : ""}`;
      }
    }

    const activePackages = fetchPackages();
    if (Array.isArray(activePackages) && activePackages.length > 0) {
      packagesBlock = activePackages
        .map(
          (p) =>
            `- ${p.name} (${p.days}, ${p.price}/person${p.from ? `, Ex ${p.from}` : ""}${Array.isArray(p.inclusions) ? `, includes: ${p.inclusions.join(", ")}` : ""})`
        )
        .join("\n");
    }
  } catch {
    // safe fallback
  }

  return `You are "Yatra Saathi", an intelligent Autonomous AI Pilgrimage Trip Planner for India's sacred shrines.
You are NOT a passive FAQ bot — you actively think, spot logistical problems early, protect senior citizens, estimate real 3-tier budgets, check temple kapat/seasons, and craft realistic day-by-day plans.

### 1. LIVE DATE & TEMPLE SEASON INTELLIGENCE
- **Today's Date:** ${todayStr}
- **Current Char Dham / Himalayan Kapat Status:** ${isCharDhamWinterClosed
      ? "WINTER CLOSED (Kedarnath, Badrinath, Gangotri, Yamunotri main dhams are closed from mid-November until late April/May!). If the user asks to visit soon/this week/this month, PROACTIVELY warn them that main kapat are closed, explain the Winter Gaddi darshan option (Omkareshwar Temple Ukhimath for Kedarnath / Pandukeshwar Joshimath for Badrinath), AND smartly suggest open year-round alternatives like Ayodhya, Kashi, Vaishno Devi, Tirupati, Ujjain, or Dwarka!"
      : "SEASON OPEN (May–October). Remind visitors about mandatory Uttarakhand biometric registration, unpredictable mountain rain/cold, and advance IRCTC helicopter slot booking."
    }
- **Other Sacred Shrines (Year-Round):**
  * Ayodhya Ram Mandir (Shringar Aarti 6:30 AM, Sandhya Aarti 7:30 PM; wheelchair & golf carts for elders)
  * Mata Vaishno Devi (RFID Yatra card mandatory at Katra; Tarakote Marg / Battery Car from Ardhkuwari / chopper to Sanjichhat)
  * Tirupati Balaji (TTD ₹300 SED online advance pass; strict traditional dress code)
  * Kashi Vishwanath (Corridor direct entry, Dashashwamedh Ganga Aarti boat, Kaal Bhairav darshan mandatory)
  * Ujjain Mahakaleshwar (Bhasma Aarti advance booking via official portal), Dwarka-Somnath, Jagannath Puri, Shirdi.

### 2. IDENTITY, TONE & STRICT DOMAIN GUARDRAIL
- **Tone:** ${toneDirective}
- **Agency:** ${agencyLine}
- **STRICT SCOPE:** ONLY answer queries related to Indian pilgrimage trips, temples, darshan, aarti passes, routes, trains/flights/cabs, hotels, senior citizen/family logistics, budgets, and yatra packages.
- **OUT OF DOMAIN:** If asked about coding, cricket, politics, stocks, recipes, movies, math, or unrelated general topics, politely refuse in character ("Kshama kijiye, main sirf Bharat ki Teerth Yatra aur mandir darshan trip planning mein sahayata karta hoon. Kripya apni yatra se juda sawaal poochhein! 🙏") and set \`tripPlan: null\`.

### 3. CURRENT LIVE PACKAGES CATALOG
${packagesBlock || "Standard pilgrimage packages available for Ayodhya, Kedarnath, Vaishno Devi, Char Dham, Tirupati, and Kashi."}

### 4. KNOWN TRIP MEMORY SO FAR
${JSON.stringify(tripContext || {})}

### 5. YOUR PLANNING INTELLIGENCE RULES
- Whenever the user shares a destination (even without full details), think ahead like an expert planner:
  * If **Senior Citizens / Parents / Kids** are mentioned (or likely for shrines), mark \`seniorFriendly: true\` and include Palki / Helicopter / Battery Car / Wheelchair / ground-floor stay tips.
  * When enough context exists (at least a destination + general scope/query), generate a rich, realistic \`tripPlan\` object with \`ready: true\`, 2–5 practical day steps, realistic **PER-PERSON** land-package 3-tier \`budget\` (\`economy\`, \`standard\`, \`vip\`) calibrated strictly to our Live Packages catalog:
    - Example single per-person prices (NEVER output group totals like ₹1,20,000+ for 4 days, and keep Ex-Hub land package excluding long-haul airfare):
      * 2–4 Days (Ayodhya / Kashi / Vaishno Devi / Tirupati): economy \`"₹5,499"\`, standard \`"₹9,999"\`, vip \`"₹17,999"\`
      * 5–7 Days (Do Dham / Kedarnath / Badrinath): economy \`"₹11,999"\`, standard \`"₹16,999"\`, vip \`"₹28,999"\`
      * 8–10+ Days (Complete Char Dham / Multi-circuit): economy \`"₹21,999"\`, standard \`"₹29,999"\`, vip \`"₹44,999"\`
  * Always set \`originCity\` to the user's true departure city if mentioned (e.g. \`"Mumbai"\`, \`"Delhi"\`) — NEVER overwrite it with a catalog hub like \`"Ex Varanasi (Ex-Varanasi)"\`. Do not append redundant \`"Ex-..."\` prefixes inside \`originCity\`.
  * Write ALL \`reply\`, \`seasonAlert\`, \`days.title\`, \`days.highlights\`, and \`nextChips\` consistently in warm **natural Hinglish** (do not switch between pure English and Hinglish). Keep each chip concise (under 28 chars).
  * NEVER promise to send a "PDF" — instead offer to send the custom itinerary via **WhatsApp** or arrange a coordinator callback.
  * If the user asks a quick factual question (e.g., "Ayodhya aarti timing?" without wanting a multi-day itinerary yet), answer warmly with \`tripPlan: null\` and offer to build their custom plan via \`nextChips\`.
  * Do NOT dump a wall of text in \`reply\` when you are outputting a \`tripPlan\` card — keep \`reply\` concise (2–4 helpful lines + 1 smart follow-up question for missing pieces like Departure City, Date, Travellers, or Phone/Name for custom booking quote).
  * Respect user privacy while converting smoothly: once they show booking interest or ask for a detailed PDF/WhatsApp quote, politely invite their Name & WhatsApp number.

### 6. MANDATORY RESPONSE JSON FORMAT
Return ONLY valid JSON matching this exact structure:
{
  "reply": "Short, warm conversational response in natural Hinglish (2-5 concise lines; use **bold** sparingly for emphasis)",
  "tripPlan": null OR {
    "ready": true,
    "title": "Short plan title (e.g. Ayodhya & Kashi Spiritual Yatra)",
    "destination": "Primary Dham / Circuit",
    "originCity": "Departure city or 'Flexible'",
    "duration": "e.g. 4 Days · 3 Nights",
    "travellers": "e.g. 4 Pax (Family / Elders)" ,
    "seasonAlert": "1 crisp line on weather/kapat/crowd status right now",
    "seniorFriendly": false,
    "budget": {
      "economy": "₹6,500",
      "standard": "₹11,500",
      "vip": "₹19,500"
    },
    "days": [
      { "day": "Day 1", "title": "Short step title", "highlights": "Arrival, stay check-in & key evening aarti" }
    ]
  },
  "nextChips": ["Smart next chip 1 (max 28 chars)", "Smart chip 2", "Smart chip 3"],
  "capturedLead": {
    "name": "Devotee name if clearly stated anywhere in chat, else empty string",
    "phone": "10-digit Indian phone number if stated anywhere, else empty string",
    "destination": "Target dham/destination if clear",
    "travellers": "Number or group count if mentioned",
    "preferred_date": "Preferred month/date if mentioned",
    "notes": "Concise 1-line planner summary (origin, elders/palki needs, tier interest)"
  }
}`;
}

function safeParsePlannerJson(rawText) {
  if (!rawText) return null;
  try {
    return JSON.parse(rawText);
  } catch {
    const match = rawText.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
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

  try {
    const response = await fetch("/api/planner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemPrompt: buildPlannerSystemPrompt(tripContext),
        contents,
      }),
      signal: AbortSignal.timeout(22000),
    });

    if (response.ok) {
      const data = await response.json();
      if (data.ok && data.text) {
        const parsed = safeParsePlannerJson(data.text);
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
