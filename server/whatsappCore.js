import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { runPlannerRequest } from "../api/planner.js";
import {
  INITIAL_PACKAGES,
  buildOfflineFallbackReply,
  buildYatraSystemPrompt,
  formatPlanForWhatsApp,
} from "../shared/yatraBrain.js";

const GRAPH_VERSION = "v21.0";

export function normalizePhoneDigits(phone = "") {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }
  return digits;
}

export function getShortLeadPhone(phone = "") {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function getServerRuntimeEnv(overrideEnv = {}) {
  const supabaseUrl = (
    overrideEnv.VITE_SUPABASE_URL ||
    overrideEnv.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ""
  ).trim();

  const supabaseKey = (
    overrideEnv.SUPABASE_SERVICE_ROLE_KEY ||
    overrideEnv.VITE_SUPABASE_ANON_KEY ||
    overrideEnv.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ""
  ).trim();

  const geminiKey = (
    overrideEnv.GEMINI_API_KEY ||
    overrideEnv.VITE_GEMINI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    ""
  ).trim();

  return { supabaseUrl, supabaseKey, geminiKey };
}

export function createServerSupabase(env) {
  if (!env?.supabaseUrl || !env?.supabaseKey) {
    return null;
  }
  return createClient(env.supabaseUrl, env.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function deriveVaultKey(secretSeed) {
  const seed = secretSeed || "fallback-local-yatra-vault-seed";
  return crypto.createHash("sha256").update(`${seed}::yatra-wa-vault-v1`).digest();
}

export function encryptSecret(plaintext, secretSeed) {
  if (!plaintext || typeof plaintext !== "string") return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveVaultKey(secretSeed), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(cipherText, secretSeed) {
  if (!cipherText || typeof cipherText !== "string") return "";
  const parts = cipherText.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") return "";
  try {
    const [, ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      deriveVaultKey(secretSeed),
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decoded = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return decoded.toString("utf8");
  } catch {
    return "";
  }
}

export function makeTokenHint(token = "") {
  const trimmed = token.trim();
  if (trimmed.length <= 10) return trimmed ? "••••••••" : "";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export async function ensureWhatsappConfig(supabase) {
  const { data: existing, error } = await supabase
    .from("whatsapp_config")
    .select("*")
    .eq("id", "default")
    .maybeSingle();

  if (existing) return existing;

  const newToken = `yatra-${crypto.randomBytes(10).toString("hex")}`;
  const { data: inserted, error: insertErr } = await supabase
    .from("whatsapp_config")
    .upsert(
      {
        id: "default",
        verify_token: newToken,
        packages_snapshot: INITIAL_PACKAGES,
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (insertErr) {
    throw new Error(error?.message || insertErr.message || "Failed to initialize whatsapp_config");
  }
  return inserted;
}

export function sanitizePublicConfig(row) {
  if (!row) return null;
  const packages = Array.isArray(row.packages_snapshot) && row.packages_snapshot.length > 0
    ? row.packages_snapshot
    : INITIAL_PACKAGES;

  return {
    connected: Boolean(row.phone_number_id && row.token_cipher),
    phoneNumberId: row.phone_number_id || "",
    wabaId: row.waba_id || "",
    displayPhone: row.display_phone || "",
    verifiedName: row.verified_name || "",
    verifyToken: row.verify_token || "",
    tokenHint: row.token_hint || "",
    aiEnabled: row.ai_enabled !== false,
    webhookVerified: Boolean(row.webhook_verified),
    agencyName: row.agency_name || "Bhakti Yatra Tours & Travels",
    departureCity: row.departure_city || "New Delhi / Haridwar",
    helplineTimings: row.helpline_timings || "06:00 AM - 10:00 PM (All 7 Days)",
    aiTone: row.ai_tone || "bhakt",
    packagesCount: packages.length,
    lastWebhookAt: row.last_webhook_at || null,
    lastError: row.last_error || "",
    updatedAt: row.updated_at || null,
  };
}

export async function fetchMetaPhoneProfile(phoneNumberId, accessToken) {
  const cleanId = String(phoneNumberId || "").trim();
  const cleanToken = String(accessToken || "").trim();
  if (!cleanId || !cleanToken) {
    return { ok: false, error: "Phone Number ID and Access Token are required." };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(cleanId)}?fields=id,display_phone_number,verified_name,quality_rating`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${cleanToken}` },
        signal: AbortSignal.timeout(10000),
      }
    );
    const data = await res.json();
    if (!res.ok || data.error) {
      return {
        ok: false,
        error: data?.error?.message || `Meta Graph API returned HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      id: data.id || cleanId,
      displayPhone: data.display_phone_number || "",
      verifiedName: data.verified_name || "WhatsApp Business",
      qualityRating: data.quality_rating || "",
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to reach Meta Graph API",
    };
  }
}

export async function sendMetaWhatsAppText({ phoneNumberId, accessToken, to, body }) {
  const cleanTo = normalizePhoneDigits(to);
  if (!phoneNumberId || !accessToken || !cleanTo || !body) {
    return { ok: false, error: "Missing Meta credentials, recipient phone, or message body." };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: cleanTo,
          type: "text",
          text: {
            preview_url: false,
            body: String(body).slice(0, 4090),
          },
        }),
        signal: AbortSignal.timeout(12000),
      }
    );

    const data = await res.json();
    if (!res.ok || data.error) {
      return {
        ok: false,
        error: data?.error?.message || `Meta send failed with HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      waMessageId: data?.messages?.[0]?.id || null,
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Network failure sending WhatsApp message",
    };
  }
}

async function syncWhatsAppLead({ supabase, session, phone, contactName, capturedLead, tripPlan }) {
  const shortPhone = getShortLeadPhone(phone);
  const existingLeadId = session?.lead_id || null;

  let targetLeadId = existingLeadId;
  if (!targetLeadId && shortPhone) {
    const { data: matched } = await supabase
      .from("leads")
      .select("id")
      .eq("phone", shortPhone)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (matched?.id) targetLeadId = matched.id;
  }

  const candidateName =
    (capturedLead?.name || "").trim() ||
    (contactName || "").trim() ||
    (session?.contact_name || "").trim() ||
    "WhatsApp Customer";

  const destination =
    (capturedLead?.destination || "").trim() ||
    (tripPlan?.destination || "").trim() ||
    (session?.trip_context?.destination || "").trim();

  const travellers =
    (capturedLead?.travellers || "").trim() ||
    (tripPlan?.travellers || "").trim() ||
    (session?.trip_context?.travellers || "").trim();

  const preferredDate =
    (capturedLead?.preferred_date || "").trim() ||
    (session?.trip_context?.preferredDate || "").trim();

  const noteCore =
    (capturedLead?.notes || "").trim() ||
    (tripPlan?.title ? `Interested in ${tripPlan.title}` : "Active WhatsApp pilgrimage inquiry");

  const leadNotes = `[WhatsApp AI] ${noteCore}`;

  if (targetLeadId) {
    const patch = {};
    if (candidateName && candidateName !== "WhatsApp Customer") patch.name = candidateName;
    if (shortPhone) patch.phone = shortPhone;
    if (destination) patch.destination = destination;
    if (travellers) patch.travellers = travellers;
    if (preferredDate) patch.preferred_date = preferredDate;
    if (leadNotes) patch.notes = leadNotes;

    const { data: updated, error } = await supabase
      .from("leads")
      .update(patch)
      .eq("id", targetLeadId)
      .select("id")
      .maybeSingle();

    if (!error && updated?.id) return updated.id;
  }

  const newLead = {
    id: crypto.randomUUID(),
    name: candidateName,
    phone: shortPhone || phone,
    destination: destination || "Pilgrimage Yatra",
    travellers: travellers || "",
    preferred_date: preferredDate || "",
    status: "new",
    notes: leadNotes,
    created_at: new Date().toISOString(),
  };

  const { data: created, error: createErr } = await supabase
    .from("leads")
    .insert([newLead])
    .select("id")
    .single();

  if (createErr) {
    console.warn("[whatsappCore] Lead sync warning:", createErr.message);
    return targetLeadId || null;
  }
  return created?.id || null;
}

export async function loadLiveBrainInputs(supabase, configRow) {
  let packagesList =
    Array.isArray(configRow?.packages_snapshot) && configRow.packages_snapshot.length > 0
      ? configRow.packages_snapshot
      : INITIAL_PACKAGES;

  let tone = configRow?.ai_tone || "bhakt";
  let agencyInfo = {
    name: configRow?.agency_name || "Bhakti Yatra Tours & Travels",
    departureCity: configRow?.departure_city || "New Delhi / Haridwar",
    timings: configRow?.helpline_timings || "06:00 AM - 10:00 PM (All 7 Days)",
  };

  try {
    const [{ data: pkgRows }, { data: settingsRow }] = await Promise.all([
      supabase.from("packages").select("*").eq("status", "active").order("sort_order", { ascending: true }),
      supabase.from("app_settings").select("*").eq("id", "default").maybeSingle(),
    ]);

    if (Array.isArray(pkgRows) && pkgRows.length > 0) {
      packagesList = pkgRows.map((p) => ({
        ...p,
        from: p.departure_from || p.from || "",
      }));
    }
    if (settingsRow) {
      tone = settingsRow.ai_tone || tone;
      agencyInfo = {
        name: settingsRow.agency_name || agencyInfo.name,
        departureCity: settingsRow.departure_city || agencyInfo.departureCity,
        timings: settingsRow.helpline_timings || agencyInfo.timings,
      };
    }
  } catch {
    // keep whatsapp_config values on fallback
  }

  return { tone, agencyInfo, packagesList };
}

/**
 * Dry-run AI WhatsApp reply preview (zero database writes, zero fake leads)
 */
export async function previewWhatsAppAgentReply({ supabase, geminiKey, configRow, userText }) {
  const cleanText = String(userText || "").trim();
  if (!cleanText) {
    return { ok: false, error: "Message text is required" };
  }

  const liveInputs = await loadLiveBrainInputs(supabase, configRow);
  const systemPrompt = buildYatraSystemPrompt({
    tripContext: {},
    tone: liveInputs.tone,
    agencyInfo: liveInputs.agencyInfo,
    packagesList: liveInputs.packagesList,
    channel: "whatsapp",
  });

  let parsed = null;
  let aiSource = "offline";
  if (geminiKey && geminiKey.trim().length >= 10) {
    const aiResult = await runPlannerRequest(geminiKey, {
      systemPrompt,
      contents: [{ role: "user", parts: [{ text: cleanText }] }],
    });
    if (aiResult.ok && aiResult.parsed) {
      parsed = aiResult.parsed;
      aiSource = aiResult.model || "gemini";
    }
  }

  if (!parsed) {
    parsed = buildOfflineFallbackReply(cleanText);
  }

  return {
    ok: true,
    dryRun: true,
    aiSource,
    reply: formatPlanForWhatsApp(parsed, liveInputs.agencyInfo.name),
  };
}

export async function processInboundWhatsAppTurn({
  supabase,
  geminiKey,
  configRow,
  phone,
  contactName = "",
  userText,
  waMessageId = null,
  isSimulated = false,
}) {
  const cleanPhone = normalizePhoneDigits(phone);
  const textBody = String(userText || "").trim();
  if (!cleanPhone || !textBody) {
    return { ok: false, error: "Phone and message text are required" };
  }

  // Deduplicate Meta webhook retries by WhatsApp message ID
  if (waMessageId) {
    const { data: dup } = await supabase
      .from("whatsapp_messages")
      .select("id")
      .eq("wa_message_id", waMessageId)
      .maybeSingle();
    if (dup?.id) {
      return { ok: true, deduplicated: true };
    }
  }

  // Load or initialize session
  const { data: existingSession } = await supabase
    .from("whatsapp_sessions")
    .select("*")
    .eq("phone", cleanPhone)
    .maybeSingle();

  const resolvedName =
    contactName?.trim() || existingSession?.contact_name || "WhatsApp Customer";

  const nowIso = new Date().toISOString();
  const { data: session } = await supabase
    .from("whatsapp_sessions")
    .upsert(
      {
        phone: cleanPhone,
        contact_name: resolvedName,
        ai_paused: existingSession?.ai_paused || false,
        lead_id: existingSession?.lead_id || null,
        trip_context: existingSession?.trip_context || {},
        last_message_preview: textBody.slice(0, 140),
        last_message_at: nowIso,
      },
      { onConflict: "phone" }
    )
    .select("*")
    .single();

  // Persist inbound message
  await supabase.from("whatsapp_messages").insert([
    {
      phone: cleanPhone,
      direction: "inbound",
      sender_type: "user",
      body: textBody,
      wa_message_id: waMessageId || null,
      metadata: { isSimulated, contactName: resolvedName },
    },
  ]);

  // Stop if AI globally disabled or paused for human takeover on this thread
  if (configRow.ai_enabled === false || session?.ai_paused) {
    return {
      ok: true,
      aiSkipped: true,
      reason: configRow.ai_enabled === false ? "global_disabled" : "session_paused",
    };
  }

  // Load recent conversation turns for coherent AI memory
  const { data: recentRows } = await supabase
    .from("whatsapp_messages")
    .select("direction, body, created_at")
    .eq("phone", cleanPhone)
    .order("created_at", { ascending: false })
    .limit(12);

  const orderedTurns = Array.isArray(recentRows) ? [...recentRows].reverse() : [];
  const contents = orderedTurns.map((row) => ({
    role: row.direction === "inbound" ? "user" : "model",
    parts: [{ text: row.body }],
  }));

  if (contents.length === 0) {
    contents.push({ role: "user", parts: [{ text: textBody }] });
  }

  const liveInputs = await loadLiveBrainInputs(supabase, configRow);
  const systemPrompt = buildYatraSystemPrompt({
    tripContext: session?.trip_context || {},
    tone: liveInputs.tone,
    agencyInfo: liveInputs.agencyInfo,
    packagesList: liveInputs.packagesList,
    channel: "whatsapp",
  });

  let parsed = null;
  let aiSource = "offline";

  if (geminiKey && geminiKey.trim().length >= 10) {
    const aiResult = await runPlannerRequest(geminiKey, { systemPrompt, contents });
    if (aiResult.ok && aiResult.parsed) {
      parsed = aiResult.parsed;
      aiSource = aiResult.model || "gemini";
    }
  }

  if (!parsed) {
    parsed = buildOfflineFallbackReply(textBody);
  }

  const formattedReply = formatPlanForWhatsApp(parsed, configRow.agency_name);

  // Merge updated trip context cleanly
  const nextContext = {
    ...(session?.trip_context || {}),
    ...(parsed.tripPlan?.destination ? { destination: parsed.tripPlan.destination } : {}),
    ...(parsed.tripPlan?.originCity && parsed.tripPlan.originCity !== "Flexible"
      ? { originCity: parsed.tripPlan.originCity }
      : {}),
    ...(parsed.tripPlan?.travellers ? { travellers: parsed.tripPlan.travellers } : {}),
    ...(parsed.capturedLead?.preferred_date
      ? { preferredDate: parsed.capturedLead.preferred_date }
      : {}),
    ...(parsed.capturedLead?.name ? { name: parsed.capturedLead.name } : {}),
    ...(parsed.tripPlan?.seniorFriendly ? { seniorFriendly: true } : {}),
  };

  // Sync lead automatically into CRM `public.leads`
  const syncedLeadId = await syncWhatsAppLead({
    supabase,
    session,
    phone: cleanPhone,
    contactName: resolvedName,
    capturedLead: parsed.capturedLead || {},
    tripPlan: parsed.tripPlan || null,
  });

  // Dispatch reply on live Meta Cloud API when connected & not in CRM simulator
  let delivery = { ok: true, waMessageId: null, skippedMeta: isSimulated };
  const accessToken = decryptSecret(configRow.token_cipher, geminiKey);

  if (!isSimulated && configRow.phone_number_id && accessToken) {
    delivery = await sendMetaWhatsAppText({
      phoneNumberId: configRow.phone_number_id,
      accessToken,
      to: cleanPhone,
      body: formattedReply,
    });

    if (!delivery.ok) {
      await supabase
        .from("whatsapp_config")
        .update({ last_error: delivery.error || "Meta send error", updated_at: new Date().toISOString() })
        .eq("id", "default");
    } else {
      await supabase
        .from("whatsapp_config")
        .update({ last_error: "", updated_at: new Date().toISOString() })
        .eq("id", "default");
    }
  }

  // Persist outbound message & refresh session state
  const replyIso = new Date().toISOString();
  await supabase.from("whatsapp_messages").insert([
    {
      phone: cleanPhone,
      direction: "outbound",
      sender_type: "ai",
      body: formattedReply,
      wa_message_id: delivery.waMessageId || null,
      metadata: {
        aiSource,
        isSimulated,
        deliveryOk: delivery.ok,
        deliveryError: delivery.error || null,
        hasTripPlan: Boolean(parsed.tripPlan?.ready),
      },
    },
  ]);

  await supabase
    .from("whatsapp_sessions")
    .update({
      contact_name: parsed.capturedLead?.name?.trim() || resolvedName,
      lead_id: syncedLeadId,
      trip_context: nextContext,
      last_message_preview: formattedReply.replace(/\s+/g, " ").slice(0, 140),
      last_message_at: replyIso,
    })
    .eq("phone", cleanPhone);

  return {
    ok: true,
    phone: cleanPhone,
    reply: formattedReply,
    aiSource,
    leadId: syncedLeadId,
    delivery,
    hasTripPlan: Boolean(parsed.tripPlan?.ready),
  };
}
