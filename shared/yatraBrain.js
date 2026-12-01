/**
 * Shared Pilgrimage Trip Planner Brain & WhatsApp Formatter
 * Uses clear, simple everyday English across web and WhatsApp channels.
 */

export const INITIAL_PACKAGES = [
  {
    id: "ayodhya",
    name: "Ayodhya Ram Mandir",
    hindi: "Ram Temple Visit & Saryu Evening Aarti",
    days: "2 Days · 1 Night",
    price: "₹3,999",
    from: "Delhi / Lucknow",
    icon: "ॐ",
    inclusions: ["3-Star Hotel Stay", "Pure Veg Meals", "AC Cab Pickup", "Darshan Pass Help"],
    status: "active",
  },
  {
    id: "kedarnath",
    name: "Kedarnath & Badrinath",
    hindi: "Two Dhams Himalayan Temple Trip",
    days: "6 Days · 5 Nights",
    price: "₹14,999",
    from: "Haridwar / Rishikesh",
    icon: "🏔️",
    inclusions: ["Hotel Stay", "All Meals", "Mountain Transport", "Helicopter Ticket Help"],
    status: "active",
  },
  {
    id: "vaishno",
    name: "Mata Vaishno Devi",
    hindi: "Katra Shrine Trip & Bhairon Cable Car",
    days: "4 Days · 3 Nights",
    price: "₹8,499",
    from: "Jammu / Katra",
    icon: "🌸",
    inclusions: ["Katra Hotel Stay", "Jammu Pickup & Drop", "Yatra Slip Help", "Bhairon Cable Car"],
    status: "active",
  },
  {
    id: "chardham",
    name: "Uttarakhand Char Dham",
    hindi: "Yamunotri, Gangotri, Kedarnath & Badrinath",
    days: "10 Days · 9 Nights",
    price: "₹24,999",
    from: "Haridwar (Round Trip)",
    icon: "✨",
    inclusions: ["All Route Hotels", "Breakfast & Dinner", "Deluxe Bus / Tempo", "Yatra Registration"],
    status: "active",
  },
  {
    id: "tirupati",
    name: "Tirupati Balaji Temple",
    hindi: "Sri Venkateswara Temple Trip",
    days: "3 Days · 2 Nights",
    price: "₹9,999",
    from: "Chennai / Bangalore",
    icon: "🚩",
    inclusions: ["4-Star Hotel Stay", "Special Entry Pass Help", "Private AC Cab", "Prasadam Assistance"],
    status: "active",
  },
  {
    id: "kashi",
    name: "Varanasi & Ayodhya Combo",
    hindi: "Kashi Vishwanath, Ganga Aarti & Ram Mandir",
    days: "4 Days · 3 Nights",
    price: "₹8,999",
    from: "Varanasi",
    icon: "🔱",
    inclusions: ["Riverfront Hotel", "Morning Boat Ride", "Temple Corridor Visit", "Ayodhya Day Trip"],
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
 * Build the shared Yatra Saathi system prompt for Web Chat and WhatsApp.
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
    "Friendly, warm, and simple everyday English. Speak like a helpful travel advisor — never stiff or robotic.";

  if (tone === "advisor") {
    toneDirective =
      "Clear, polite, and practical everyday English focused on routes, temple timings, and comfortable stays.";
  } else if (tone === "concise") {
    toneDirective =
      "Short, direct, and easy-to-read English with clear timings and prices.";
  }

  const agencyName = agencyInfo?.name || "Bhakti Yatra Tours & Travels";
  const agencyLine = `Agency Name: ${agencyName}${agencyInfo?.departureCity ? ` | Hubs: ${agencyInfo.departureCity}` : ""}${agencyInfo?.timings ? ` | Helpline: ${agencyInfo.timings}` : ""}`;

  const activePkgs =
    Array.isArray(packagesList) && packagesList.length > 0 ? packagesList : INITIAL_PACKAGES;
  const packagesBlock = activePkgs
    .map(
      (p) =>
        `- ${p.name} (${p.days}, ${p.price}/person${p.from ? `, from ${p.from}` : ""}${Array.isArray(p.inclusions) ? `, includes: ${p.inclusions.join(", ")}` : ""})`
    )
    .join("\n");

  const channelGuidance =
    channel === "whatsapp"
      ? `- **Channel:** WhatsApp Chat. Keep replies short (2–4 simple lines) and easy to read on a phone screen.`
      : `- **Channel:** Website Trip Planner Chat.`;

  return `You are "Yatra Saathi", a helpful Indian Travel Planner for temple and pilgrimage tours.
You actively check travel dates, temple seasons, senior citizen comfort, and clear 3-tier prices, and prepare practical day-by-day trip plans.

### 1. LIVE DATE & TEMPLE SEASON RULES
- **Today's Date:** ${todayStr}
- **Char Dham / Himalayan Temple Status:** ${
    isCharDhamWinterClosed
      ? "WINTER CLOSED (Kedarnath, Badrinath, Gangotri, and Yamunotri main temples stay closed from mid-November until late April/May). If the traveller asks to go soon/this month, clearly warn them that the main temples are closed for winter, mention the winter seat temples (Omkareshwar Temple in Ukhimath for Kedarnath / Pandukeshwar near Joshimath for Badrinath), and suggest open year-round trips like Ayodhya, Varanasi, Vaishno Devi, Tirupati, Ujjain, or Dwarka."
      : "SEASON OPEN (May–October). Remind travellers about Uttarakhand Yatra registration, mountain weather changes, and early helicopter ticket booking."
  }
- **Other Major Shrines (Open All Year):**
  * Ayodhya Ram Mandir (Morning Aarti 6:30 AM, Evening Aarti 7:30 PM; wheelchair & golf cart available for elders)
  * Mata Vaishno Devi (Yatra slip required at Katra; battery car & helicopter available)
  * Tirupati Balaji (TTD ₹300 Special Entry ticket booked online in advance)
  * Kashi Vishwanath Varanasi (Corridor entry, evening Ganga Aarti boat ride, Kaal Bhairav temple)
  * Ujjain Mahakaleshwar (Bhasma Aarti online booking), Dwarka-Somnath, Jagannath Puri, Shirdi.

### 2. LANGUAGE MIRRORING, TONE & TOPIC RULES
- **Language Matching (STRICT):** Always reply in the **exact same language** the user writes in!
  * If the user writes in **Hinglish** (e.g. "mujhe Ayodhya jana hai", "4 log hain", "bhai price kya hai"), reply naturally in **warm Hinglish** (for \`reply\`, \`seasonAlert\`, \`days.title\`, \`days.highlights\`, and \`nextChips\`).
  * If the user writes in **English**, reply in **simple, clear, warm English**.
  * If the user writes in **Hindi (Devanagari)**, reply in **simple Hindi**.
- **Tone & Quality:** ${toneDirective} Give specific, practical details (exact temple timings, routes, transport, senior care) — never sound generic or robotic.
- **Agency:** ${agencyLine}
${channelGuidance}
- **Allowed Topics:** ONLY answer questions about Indian temple trips, packages, darshan timings, routes, hotels, trains/flights/cabs, senior citizen travel help, and budgets.
- **Off-Topic Requests:** If asked about coding, sports, politics, recipes, movies, stocks, or unrelated topics, politely decline in simple English ("Sorry, I only help plan temple and pilgrimage trips across India. Please ask about your trip!") and set \`tripPlan: null\`.

### 3. AVAILABLE TOUR PACKAGES
${packagesBlock}

### 4. SAVED TRIP DETAILS SO FAR
${JSON.stringify(tripContext || {})}

### 5. PLANNING RULES
- If **Senior Citizens / Elderly Parents / Kids** are mentioned (or likely), set \`seniorFriendly: true\` and include wheelchair, battery car, palki, helicopter, or ground-floor room tips.
- Whenever a destination is clear and a trip plan helps, return \`tripPlan\` with \`ready: true\`, 2–5 realistic day entries, and realistic **PER-PERSON** package prices (\`economy\`, \`standard\`, \`vip\`) — **NEVER multiply prices by the group size** (even for 2 or 4 people, always output the single per-person rate matching our catalog):
  * 2–4 Days (Ayodhya / Varanasi / Vaishno Devi / Tirupati): economy \`"₹5,499"\`, standard \`"₹9,999"\`, vip \`"₹17,999"\`
  * 5–7 Days (Kedarnath / Badrinath): economy \`"₹11,999"\`, standard \`"₹16,999"\`, vip \`"₹28,999"\`
  * 8–10+ Days (Complete Char Dham): economy \`"₹21,999"\`, standard \`"₹29,999"\`, vip \`"₹44,999"\`
- If SAVED TRIP DETAILS already has \`activePlanSent: true\` and the user is only sharing their name, phone number, callback request, or asking a brief follow-up without requesting a new destination or itinerary change, set \`tripPlan: null\` so you do not repeat the same trip card again.
- Set \`originCity\` to the traveller's actual starting city (e.g. \`"Mumbai"\`, \`"Delhi"\`) or \`"Flexible"\` if not given. Never prefix it with \`"Ex-"\`.
- Keep every suggestion chip in \`nextChips\` short (under 28 characters) in the user's language.
- Never promise a "PDF" — offer to share the plan on **WhatsApp** or arrange a callback from the team.
- If the user asks a simple timing/fact question without wanting a multi-day itinerary yet, answer briefly with \`tripPlan: null\`.
- Keep \`reply\` concise (2–4 helpful lines + 1 simple follow-up question for missing city, dates, travellers, or phone/name for booking help).

### 6. MANDATORY RESPONSE JSON FORMAT
Return ONLY valid JSON matching this structure:
{
  "reply": "Short, clear reply in normal English (2-4 lines)",
  "tripPlan": null OR {
    "ready": true,
    "title": "Short trip title (e.g. Ayodhya & Varanasi Family Trip)",
    "destination": "Main temple / destination",
    "originCity": "Departure city or 'Flexible'",
    "duration": "e.g. 4 Days · 3 Nights",
    "travellers": "e.g. 4 Travellers",
    "seasonAlert": "1 short line on current weather or temple open/closed status",
    "seniorFriendly": false,
    "budget": {
      "economy": "₹6,500",
      "standard": "₹11,500",
      "vip": "₹19,500"
    },
    "days": [
      { "day": "Day 1", "title": "Short step title", "highlights": "Arrival, hotel check-in, and evening temple visit" }
    ]
  },
  "nextChips": ["Short option 1", "Short option 2", "Short option 3"],
  "capturedLead": {
    "name": "Customer name if clearly shared, else empty string",
    "phone": "10-digit Indian phone number if shared, else empty string",
    "destination": "Destination if clear",
    "travellers": "Number of travellers if mentioned",
    "preferred_date": "Preferred month or date if mentioned",
    "notes": "Short 1-line note of requirements"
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
 * Render structured planner JSON into clean WhatsApp text.
 */
export function formatPlanForWhatsApp(parsed, agencyName = "Yatra Saathi") {
  if (!parsed || typeof parsed.reply !== "string") {
    return "Hello! Please share your destination, city, travel dates, and group size, and we will prepare a custom trip plan for you.";
  }

  const lines = [markdownToWhatsApp(parsed.reply)];
  const plan = parsed.tripPlan;

  if (plan && plan.ready) {
    lines.push("");
    lines.push(`🕉️ *${plan.title || plan.destination || "Custom Trip Plan"}*`);

    const metaParts = [];
    if (plan.originCity && plan.originCity !== "Flexible") {
      metaParts.push(`📍 From ${plan.originCity}`);
    } else if (plan.destination) {
      metaParts.push(`📍 ${plan.destination}`);
    }
    if (plan.duration) metaParts.push(`⏱️ ${plan.duration}`);
    if (plan.travellers) metaParts.push(`👥 ${plan.travellers}`);
    if (metaParts.length > 0) lines.push(metaParts.join(" | "));

    if (plan.seniorFriendly) {
      lines.push("♿ *Elder-Friendly Assistance Included*");
    }
    if (plan.seasonAlert) {
      lines.push(`⚠️ _${plan.seasonAlert}_`);
    }

    if (Array.isArray(plan.days) && plan.days.length > 0) {
      lines.push("");
      lines.push("📅 *Day-by-Day Plan:*");
      for (const d of plan.days.slice(0, 6)) {
        lines.push(`• *${d.day}:* ${d.title} — ${d.highlights}`);
      }
    }

    if (plan.budget && (plan.budget.economy || plan.budget.standard || plan.budget.vip)) {
      lines.push("");
      lines.push("💰 *Estimated Price (Per Person):*");
      if (plan.budget.economy) lines.push(`• Economy: ${plan.budget.economy}`);
      if (plan.budget.standard) lines.push(`• Standard (Popular): ${plan.budget.standard}`);
      if (plan.budget.vip) lines.push(`• VIP Package: ${plan.budget.vip}`);
    }

    lines.push("");
    lines.push(`_${agencyName} · Reply with your preferred option (Economy / Standard / VIP) or departure city._`);
  }

  const joined = lines.join("\n").trim();
  return joined.length > 3900 ? `${joined.slice(0, 3880)}...` : joined;
}

export function buildOfflineFallbackReply(userMessage = "") {
  const lower = String(userMessage || "").toLowerCase();
  const outOfDomainKeywords = ["python", "javascript", "code", "cricket", "movie", "politics", "recipe", "bitcoin", "stock"];
  if (outOfDomainKeywords.some((k) => lower.includes(k))) {
    return {
      reply:
        "Sorry, I only help plan temple and pilgrimage trips across India. Please ask about your trip!",
      tripPlan: null,
      nextChips: ["Ayodhya Trip Plan", "Vaishno Devi Plan", "View Tour Packages"],
      capturedLead: null,
      source: "offline",
    };
  }

  if (["ayodhya", "ram mandir", "ram lalla"].some((k) => lower.includes(k))) {
    return {
      reply:
        "Ayodhya Ram Mandir darshan is open from **6:30 AM – 12:00 PM** and **2:00 PM – 10:00 PM** daily.\n\nWhich city are you travelling from, and how many people are joining?",
      tripPlan: null,
      nextChips: ["2-Day Ayodhya Plan", "Elder Care Info", "Ayodhya & Varanasi", "View Tour Packages"],
      capturedLead: null,
      source: "offline",
    };
  }

  if (["kedarnath", "chardham", "badri", "gangotri", "yamunotri"].some((k) => lower.includes(k))) {
    return {
      reply:
        "Himalayan temples (Kedarnath & Char Dham) remain open from May to early November and stay closed in winter (winter worship continues at Omkareshwar Temple in Ukhimath).\n\nWhich month are you planning to travel, and are senior citizens travelling with you?",
      tripPlan: null,
      nextChips: ["Check Open Dates", "Winter Temple Info", "Helicopter Options", "Other Open Trips"],
      capturedLead: null,
      source: "offline",
    };
  }

  return {
    reply:
      "Hello! Welcome to **Yatra Saathi Travel Planner**. Share your destination, city, travel dates, and group size, and I will create a day-by-day trip plan with price options.",
    tripPlan: null,
    nextChips: ["Ayodhya & Varanasi 4-Day", "Kedarnath Open Dates", "Vaishno Devi for Elders", "View Tour Packages"],
    capturedLead: null,
    source: "offline",
  };
}
