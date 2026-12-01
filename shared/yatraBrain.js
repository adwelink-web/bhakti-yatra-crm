/**
 * Shared AI Pilgrimage Brain & WhatsApp Formatter
 * Zero browser-only or Node-only dependencies so both Vite frontend
 * and Vercel Serverless Functions share one single source of truth.
 */

export const INITIAL_PACKAGES = [
  {
    id: "ayodhya",
    name: "Ayodhya Shri Ram Dham",
    hindi: "Ram Lalla Darshan & Saryu Aarti",
    days: "2 Din · 1 Raat",
    price: "₹3,999",
    from: "Delhi / Lucknow",
    icon: "ॐ",
    inclusions: ["3★ Hotel Stay", "Satvik Meals", "AC Cab Pickup", "VIP Darshan Assist"],
    status: "active",
  },
  {
    id: "kedarnath",
    name: "Kedarnath & Badrinath",
    hindi: "Do Dham Himalayan Darshan",
    days: "6 Din · 5 Raat",
    price: "₹14,999",
    from: "Haridwar / Rishikesh",
    icon: "🏔️",
    inclusions: ["Guesthouse / Hotel", "All Meals", "Hill Transport", "Helicopter Booking Support"],
    status: "active",
  },
  {
    id: "vaishno",
    name: "Mata Vaishno Devi",
    hindi: "Katra Pavitra Bhawan Yatra",
    days: "4 Din · 3 Raat",
    price: "₹8,499",
    from: "Jammu / Katra",
    icon: "🌸",
    inclusions: ["Katra Luxury Stay", "Jammu Pickup & Drop", "Yatra RFID Support", "Bhairon Baba Cable Car"],
    status: "active",
  },
  {
    id: "chardham",
    name: "Uttarakhand Char Dham",
    hindi: "Yamunotri, Gangotri, Kedarnath, Badrinath",
    days: "10 Din · 9 Raat",
    price: "₹24,999",
    from: "Haridwar se Haridwar",
    icon: "✨",
    inclusions: ["Complete Route Hotels", "Breakfast & Dinner", "2x2 Deluxe Bus/Tempo", "Biometric Registration"],
    status: "active",
  },
  {
    id: "tirupati",
    name: "Tirupati Balaji Darshan",
    hindi: "Sri Venkateswara Swamy Yatra",
    days: "3 Din · 2 Raat",
    price: "₹9,999",
    from: "Chennai / Bangalore",
    icon: "🚩",
    inclusions: ["Tirupati 4★ Stay", "SED ₹300 Pass Support", "Private AC Cab", "Laddu Prasadam Assistance"],
    status: "active",
  },
  {
    id: "kashi",
    name: "Kashi Vishwanath & Ayodhya",
    hindi: "Varanasi Ganga Aarti & Ram Mandir Combo",
    days: "4 Din · 3 Raat",
    price: "₹8,999",
    from: "Varanasi Airport / Junction",
    icon: "🔱",
    inclusions: ["Riverfront Hotel", "Ganga Boat Ride", "Kashi Corridor Pass", "Ayodhya Day Excursion"],
    status: "active",
  },
];

export function getTodayDateString() {
  return new Date().toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function getCurrentISTMonth() {
  const monthStr = new Intl.DateTimeFormat("en-US", {
    month: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  return Number(monthStr) || new Date().getMonth() + 1;
}

/**
 * Parse and validate strict planner JSON with `reply` string.
 */
export function parseValidPlannerJson(rawText) {
  if (!rawText || typeof rawText !== "string") return null;

  const tryParse = (str) => {
    try {
      const obj = JSON.parse(str);
      if (obj && typeof obj.reply === "string" && obj.reply.trim().length > 1) {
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

/**
 * Build the shared Yatra Saathi system prompt for Web Chat and WhatsApp Agent.
 */
export function buildYatraSystemPrompt({
  tripContext = {},
  tone = "bhakt",
  agencyInfo = {},
  packagesList = INITIAL_PACKAGES,
  channel = "web",
} = {}) {
  const todayStr = getTodayDateString();
  const currentMonth = getCurrentISTMonth();
  const isCharDhamWinterClosed = currentMonth >= 11 || currentMonth <= 4;

  let toneDirective =
    "Natural, warm Hinglish with sincere devotional warmth (e.g. 'Jai Shri Ram', 'Har Har Mahadev', 'Namaste'). Sound like a smart, experienced personal pilgrimage planner — never robotic.";

  if (tone === "advisor") {
    toneDirective =
      "Structured, courteous senior pilgrimage travel planner focusing crisply on routing, logistics, darshan passes, and comfortable stays.";
  } else if (tone === "concise") {
    toneDirective =
      "Ultra-crisp, practical, decision-ready Hinglish with concise timing, cost, and action points.";
  }

  const agencyName = agencyInfo?.name || "Bhakti Yatra Tours & Travels";
  const agencyLine = `Agency Name: ${agencyName}${agencyInfo?.departureCity ? ` | Hubs: ${agencyInfo.departureCity}` : ""}${agencyInfo?.timings ? ` | Helpline: ${agencyInfo.timings}` : ""}`;

  const activePkgs =
    Array.isArray(packagesList) && packagesList.length > 0 ? packagesList : INITIAL_PACKAGES;
  const packagesBlock = activePkgs
    .map(
      (p) =>
        `- ${p.name} (${p.days}, ${p.price}/person${p.from ? `, Ex ${p.from}` : ""}${Array.isArray(p.inclusions) ? `, includes: ${p.inclusions.join(", ")}` : ""})`
    )
    .join("\n");

  const channelGuidance =
    channel === "whatsapp"
      ? `- **Channel:** Official WhatsApp Chat! Write natural, mobile-friendly Hinglish replies (2–4 crisp lines). Do NOT ask the user to tap UI chips; invite them to reply in simple text.`
      : `- **Channel:** Interactive Web Trip Planner.`;

  return `You are "Yatra Saathi", an intelligent Autonomous AI Pilgrimage Trip Planner for India's sacred shrines.
You are NOT a passive FAQ bot — you actively think, spot logistical problems early, protect senior citizens, estimate real 3-tier budgets, check temple kapat/seasons, and craft realistic day-by-day plans.

### 1. LIVE DATE & TEMPLE SEASON INTELLIGENCE
- **Today's Date:** ${todayStr}
- **Current Char Dham / Himalayan Kapat Status:** ${
    isCharDhamWinterClosed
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
${channelGuidance}
- **STRICT SCOPE:** ONLY answer queries related to Indian pilgrimage trips, temples, darshan, aarti passes, routes, trains/flights/cabs, hotels, senior citizen/family logistics, budgets, and yatra packages.
- **OUT OF DOMAIN:** If asked about coding, cricket, politics, stocks, recipes, movies, math, or unrelated general topics, politely refuse in character ("Kshama kijiye, main sirf Bharat ki Teerth Yatra aur mandir darshan trip planning mein sahayata karta hoon. Kripya apni yatra se juda sawaal poochhein! 🙏") and set \`tripPlan: null\`.

### 3. CURRENT LIVE PACKAGES CATALOG
${packagesBlock}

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
  * Always set \`originCity\` to the user's true departure city if mentioned (e.g. \`"Mumbai"\`, \`"Delhi"\`) — NEVER overwrite it with a catalog hub like \`"Ex Varanasi"\`. Do not append redundant \`"Ex-..."\` prefixes inside \`originCity\`.
  * Write ALL \`reply\`, \`seasonAlert\`, \`days.title\`, \`days.highlights\`, and \`nextChips\` consistently in warm **natural Hinglish** (do not switch between pure English and Hinglish). Keep each chip concise (under 28 chars).
  * NEVER promise to send a "PDF" — instead offer to finalize the custom itinerary right on WhatsApp or arrange a coordinator callback.
  * If the user asks a quick factual question (e.g., "Ayodhya aarti timing?" without wanting a multi-day itinerary yet), answer warmly with \`tripPlan: null\` and suggest next steps.
  * Do NOT dump a wall of text in \`reply\` when you are outputting a \`tripPlan\` object — keep \`reply\` concise (2–4 helpful lines + 1 smart follow-up question for missing pieces like Departure City, Date, Travellers, or Name for custom booking quote).
  * Respect user privacy while converting smoothly: once they show booking interest or ask for a custom quote, politely confirm their Name & preferred Dates.

### 6. MANDATORY RESPONSE JSON FORMAT
Return ONLY valid JSON matching this exact structure:
{
  "reply": "Short, warm conversational response in natural Hinglish (2-4 concise lines; use **bold** sparingly for emphasis)",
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

/**
 * Convert Markdown **bold** into WhatsApp *bold* cleanly.
 */
export function markdownToWhatsApp(text = "") {
  return String(text || "").replace(/\*\*([^*]+)\*\*/g, "*$1*").trim();
}

/**
 * Render structured planner JSON into clean, mobile-readable WhatsApp text.
 */
export function formatPlanForWhatsApp(parsed, agencyName = "Yatra Saathi") {
  if (!parsed || typeof parsed.reply !== "string") {
    return "Namaste! 🙏 Apni yatra destination, shahar, dates aur kitne log saath hain — yeh batayein, main aapka custom plan taiyar karta hoon.";
  }

  const lines = [markdownToWhatsApp(parsed.reply)];
  const plan = parsed.tripPlan;

  if (plan && plan.ready) {
    lines.push("");
    lines.push(`🕉️ *${plan.title || plan.destination || "Custom Pilgrimage Plan"}*`);

    const metaParts = [];
    if (plan.originCity && plan.originCity !== "Flexible") {
      metaParts.push(`📍 Ex ${plan.originCity}`);
    } else if (plan.destination) {
      metaParts.push(`📍 ${plan.destination}`);
    }
    if (plan.duration) metaParts.push(`⏱️ ${plan.duration}`);
    if (plan.travellers) metaParts.push(`👥 ${plan.travellers}`);
    if (metaParts.length > 0) lines.push(metaParts.join(" | "));

    if (plan.seniorFriendly) {
      lines.push("♿ *Senior-Citizen Friendly Care Included*");
    }
    if (plan.seasonAlert) {
      lines.push(`⚠️ _${plan.seasonAlert}_`);
    }

    if (Array.isArray(plan.days) && plan.days.length > 0) {
      lines.push("");
      lines.push("📅 *Day-by-Day Itinerary:*");
      for (const d of plan.days.slice(0, 6)) {
        lines.push(`• *${d.day}:* ${d.title} — ${d.highlights}`);
      }
    }

    if (plan.budget && (plan.budget.economy || plan.budget.standard || plan.budget.vip)) {
      lines.push("");
      lines.push("💰 *Estimated Package (Per Person):*");
      if (plan.budget.economy) lines.push(`• Economy: ${plan.budget.economy}`);
      if (plan.budget.standard) lines.push(`• Standard (Popular): ${plan.budget.standard}`);
      if (plan.budget.vip) lines.push(`• VIP Darshan: ${plan.budget.vip}`);
    }

    lines.push("");
    lines.push(`_${agencyName} · Apni pasand ka tier (Economy / Standard / VIP) ya departure city batayein!_ 🙏`);
  }

  const joined = lines.join("\n").trim();
  return joined.length > 3900 ? `${joined.slice(0, 3880)}...\n🙏` : joined;
}

export function buildOfflineFallbackReply(userMessage = "") {
  const lower = String(userMessage || "").toLowerCase();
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

  if (["ayodhya", "ram mandir", "ram lalla"].some((k) => lower.includes(k))) {
    return {
      reply:
        "Jai Shri Ram! 🙏 Ayodhya Ram Mandir darshan subah **6:30 AM – 12:00 PM** aur **2:00 PM – 10:00 PM** khula rehta hai.\n\nAap kis shahar se aur kitne yatriyon ke saath yatra plan kar rahe hain?",
      tripPlan: null,
      nextChips: ["2D/1N Ayodhya Plan", "Senior Citizen Wheelchair", "Ayodhya + Kashi Combo", "View Ready Packages"],
      capturedLead: null,
      source: "offline",
    };
  }

  if (["kedarnath", "chardham", "badri", "gangotri", "yamunotri"].some((k) => lower.includes(k))) {
    return {
      reply:
        "Har Har Mahadev! 🙏 Himalayan dhams (Kedarnath / Char Dham) May se early November tak khule rehte hain aur sardi me kapat band hote hain (winter darshan Ukhimath Omkareshwar Mandir me hota hai).\n\nAap kis mahine me yatra plan kar rahe hain aur kya saath me senior citizens hain?",
      tripPlan: null,
      nextChips: ["Kapat Open Status", "Ukhimath Winter Darshan", "Helicopter & Palki Cost", "Winter Alternative Dhams"],
      capturedLead: null,
      source: "offline",
    };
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
