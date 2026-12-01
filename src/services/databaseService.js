import { createClient } from "@supabase/supabase-js";

/**
 * ============================================================================
 * YATRA SAATHI — LIVE SUPABASE DATABASE SERVICE
 * Leads + App Settings backed 100% by Supabase Cloud PostgreSQL.
 * Lightweight localStorage cache is strictly offline read-through (zero mock leads).
 * ============================================================================
 */

const LOCAL_KEY = "yatra_crm_leads";

export const DEFAULT_APP_SETTINGS = {
  id: "default",
  agency_name: "Bhakti Yatra Tours & Travels",
  whatsapp_number: "",
  support_email: "",
  departure_city: "New Delhi / Haridwar",
  helpline_timings: "06:00 AM - 10:00 PM (All 7 Days)",
  ai_tone: "bhakt",
  auto_extract: true,
  welcome_msg:
    "Namaste! 🙏 Main **Yatra Saathi** hoon — aapka **AI Pilgrimage Trip Planner**.\n\nAap bas apna **Dham, City, Dates aur Family members** batayein — main abhi ke season, kapat timings, senior citizen care aur 3-tier budget ke hisaab se aapka poora custom yatra plan taiyar kar dunga!",
};

let cachedClient = null;
let cachedUrl = "";
let cachedKey = "";

/**
 * Get active Supabase client (configured cleanly via environment variables)
 */
export function getSupabase() {
  const url = import.meta.env.VITE_SUPABASE_URL || "";
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY || "";

  if (!url || !key) return null;

  if (cachedClient && cachedUrl === url && cachedKey === key) {
    return cachedClient;
  }

  try {
    cachedUrl = url;
    cachedKey = key;
    cachedClient = createClient(url, key);
    return cachedClient;
  } catch (err) {
    console.error("Supabase client creation error:", err);
    return null;
  }
}

/**
 * Check if cloud sync is configured in environment
 */
export function getStorageInfo() {
  const client = getSupabase();
  const url = import.meta.env.VITE_SUPABASE_URL || "";
  return {
    isCloud: !!client,
    url: url ? url.replace(/^https?:\/\//, "").split(".")[0] : null,
  };
}

/**
 * Read local offline cache (never returns fake/mock leads)
 */
function getLocalLeads() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Strip legacy mock seed IDs if present in old browser cache
    return parsed.filter((l) => l && !String(l.id || "").startsWith("seed-"));
  } catch {
    return [];
  }
}

function saveLocalLeads(leads) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(leads));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Wipe all leads from live Supabase DB & local cache
 */
export async function clearAllCloudLeads() {
  saveLocalLeads([]);
  const sb = getSupabase();
  if (sb) {
    try {
      await sb.from("leads").delete().neq("id", "");
    } catch (err) {
      console.warn("Supabase leads clear failed:", err);
    }
  }
  return [];
}

/**
 * Import leads array into live Supabase DB
 */
export async function importLeadsToCloud(leadsList = []) {
  const clean = (Array.isArray(leadsList) ? leadsList : []).filter(
    (l) => l && l.id && !String(l.id).startsWith("seed-")
  );
  if (!clean.length) return;
  saveLocalLeads(clean);
  const sb = getSupabase();
  if (sb) {
    await sb.from("leads").upsert(clean, { onConflict: "id" });
  }
}

/**
 * Sync local offline leads cleanly to Supabase cloud
 */
export async function syncLocalLeadsToSupabase() {
  const sb = getSupabase();
  if (!sb) return { success: false, message: "Supabase is not configured or connected!" };

  const localLeads = getLocalLeads();
  if (!localLeads.length) return { success: true, count: 0 };

  try {
    const { error } = await sb.from("leads").upsert(localLeads, { onConflict: "id" });
    if (error) throw error;
    return { success: true, count: localLeads.length };
  } catch (err) {
    console.error("Sync to Supabase failed:", err);
    return { success: false, message: err.message };
  }
}

/**
 * Create a new lead (Supabase Cloud + Offline cache)
 */
export async function createLead(lead) {
  const record = {
    id: crypto.randomUUID(),
    name: lead.name || "",
    phone: lead.phone || "",
    destination: lead.destination || "",
    travellers: lead.travellers || "",
    preferred_date: lead.preferred_date || "",
    status: lead.status || "new",
    notes: lead.notes || "",
    created_at: new Date().toISOString(),
  };

  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from("leads").insert([record]).select();
      if (!error && data?.[0]) {
        const local = getLocalLeads();
        local.unshift(data[0]);
        saveLocalLeads(local);
        return data[0];
      }
      console.warn("Supabase insert returned error, falling back to cache:", error);
    } catch (err) {
      console.warn("Supabase insert exception:", err);
    }
  }

  const leads = getLocalLeads();
  leads.unshift(record);
  saveLocalLeads(leads);
  return record;
}

/**
 * Create or update a chat lead incrementally across multi-turn conversations
 */
export async function saveOrUpdateChatLead(existingId, lead) {
  const cleanPhone = (lead.phone || "").replace(/\D/g, "").slice(-10);
  const patch = {};
  if (lead.name && lead.name.trim()) patch.name = lead.name.trim();
  if (cleanPhone && cleanPhone.length >= 10) patch.phone = cleanPhone;
  if (lead.destination && lead.destination.trim()) patch.destination = lead.destination.trim();
  if (lead.travellers && String(lead.travellers).trim()) patch.travellers = String(lead.travellers).trim();
  if (lead.preferred_date && lead.preferred_date.trim()) patch.preferred_date = lead.preferred_date.trim();
  if (lead.notes && lead.notes.trim()) patch.notes = lead.notes.trim();

  if (!patch.name && !patch.phone) return null;

  if (existingId) {
    const updated = await updateLead(existingId, patch);
    if (updated) return updated;
  }

  return createLead({
    name: patch.name || "Devotee Visitor",
    phone: patch.phone || "",
    destination: patch.destination || "Pilgrimage Yatra",
    travellers: patch.travellers || "",
    preferred_date: patch.preferred_date || "",
    status: "new",
    notes: patch.notes || "",
  });
}

/**
 * Fetch all live leads from Supabase (newest first)
 */
export async function fetchLeads() {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from("leads")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && Array.isArray(data)) {
        saveLocalLeads(data);
        return data;
      }
      console.warn("Supabase fetch returned error, using offline cache:", error);
    } catch (err) {
      console.warn("Supabase fetch exception:", err);
    }
  }
  return getLocalLeads();
}

/**
 * Update lead status or notes
 */
export async function updateLead(id, updates) {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from("leads")
        .update(updates)
        .eq("id", id)
        .select();

      if (!error && data?.[0]) {
        const leads = getLocalLeads();
        const idx = leads.findIndex((l) => l.id === id);
        if (idx !== -1) {
          leads[idx] = { ...leads[idx], ...updates };
          saveLocalLeads(leads);
        }
        return data[0];
      }
    } catch (err) {
      console.warn("Supabase update exception:", err);
    }
  }

  const leads = getLocalLeads();
  const idx = leads.findIndex((l) => l.id === id);
  if (idx !== -1) {
    leads[idx] = { ...leads[idx], ...updates };
    saveLocalLeads(leads);
    return leads[idx];
  }
  return null;
}

/**
 * Delete a lead
 */
export async function deleteLead(id) {
  const sb = getSupabase();
  if (sb) {
    try {
      await sb.from("leads").delete().eq("id", id);
    } catch (err) {
      console.warn("Supabase delete exception:", err);
    }
  }
  const leads = getLocalLeads().filter((l) => l.id !== id);
  saveLocalLeads(leads);
}

/**
 * Compute live stats from given leads array (or fetch if not supplied)
 */
export async function getLeadStats(existingLeads = null) {
  const leads = Array.isArray(existingLeads) ? existingLeads : await fetchLeads();
  const total = leads.length;
  const newCount = leads.filter((l) => l.status === "new").length;
  const contacted = leads.filter((l) => l.status === "contacted").length;
  const booked = leads.filter((l) => l.status === "booked").length;
  const cancelled = leads.filter((l) => l.status === "cancelled").length;

  const destCount = {};
  leads.forEach((l) => {
    if (l.destination) {
      const d = l.destination.trim();
      const norm = d.charAt(0).toUpperCase() + d.slice(1).toLowerCase();
      destCount[norm] = (destCount[norm] || 0) + 1;
    }
  });

  const sortedDest = Object.entries(destCount).sort((a, b) => b[1] - a[1]);
  const topDest = sortedDest[0];

  return {
    total,
    new: newCount,
    contacted,
    booked,
    cancelled,
    topDestination: topDest ? topDest[0] : "—",
    topDestCount: topDest ? topDest[1] : 0,
    destinationsList: sortedDest,
  };
}

/**
 * Read cached settings synchronously for immediate first render
 */
export function getCachedAppSettings() {
  try {
    const agency = JSON.parse(localStorage.getItem("yatra_agency_info") || "{}") || {};
    const bot = JSON.parse(localStorage.getItem("yatra_bot_settings") || "{}") || {};
    return {
      agency_name: agency.name || DEFAULT_APP_SETTINGS.agency_name,
      whatsapp_number: agency.whatsapp ?? DEFAULT_APP_SETTINGS.whatsapp_number,
      support_email: agency.email ?? DEFAULT_APP_SETTINGS.support_email,
      departure_city: agency.departureCity || DEFAULT_APP_SETTINGS.departure_city,
      helpline_timings: agency.timings || DEFAULT_APP_SETTINGS.helpline_timings,
      ai_tone: bot.tone || DEFAULT_APP_SETTINGS.ai_tone,
      auto_extract: typeof bot.autoExtract === "boolean" ? bot.autoExtract : DEFAULT_APP_SETTINGS.auto_extract,
      welcome_msg: bot.welcomeMsg || DEFAULT_APP_SETTINGS.welcome_msg,
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

function mirrorSettingsToCache(settings) {
  try {
    localStorage.setItem(
      "yatra_agency_info",
      JSON.stringify({
        name: settings.agency_name || DEFAULT_APP_SETTINGS.agency_name,
        whatsapp: settings.whatsapp_number || "",
        email: settings.support_email || "",
        departureCity: settings.departure_city || DEFAULT_APP_SETTINGS.departure_city,
        timings: settings.helpline_timings || DEFAULT_APP_SETTINGS.helpline_timings,
      })
    );
    localStorage.setItem(
      "yatra_bot_settings",
      JSON.stringify({
        tone: settings.ai_tone || "bhakt",
        autoExtract: settings.auto_extract !== false,
        welcomeMsg: settings.welcome_msg || DEFAULT_APP_SETTINGS.welcome_msg,
      })
    );
  } catch {
    // ignore storage errors
  }
}

/**
 * Fetch live Agency & AI Settings from Supabase app_settings (+ fallback connected WhatsApp display_phone)
 */
export async function fetchAppSettings() {
  const sb = getSupabase();
  if (sb) {
    try {
      const [{ data }, { data: waRow }] = await Promise.all([
        sb.from("app_settings").select("*").eq("id", "default").maybeSingle(),
        sb.from("whatsapp_config").select("display_phone, phone_number_id").eq("id", "default").maybeSingle(),
      ]);

      const merged = {
        ...DEFAULT_APP_SETTINGS,
        ...(data || {}),
      };
      if (!merged.whatsapp_number && waRow?.display_phone) {
        merged.whatsapp_number = waRow.display_phone.replace(/\D/g, "");
      }
      mirrorSettingsToCache(merged);
      return merged;
    } catch (err) {
      console.warn("Supabase fetchAppSettings error:", err);
    }
  }
  return getCachedAppSettings();
}

/**
 * Persist Agency & AI Settings live to Supabase app_settings + WhatsApp Cloud Brain
 */
export async function saveAppSettings(patch = {}) {
  const current = await fetchAppSettings();
  const next = {
    ...DEFAULT_APP_SETTINGS,
    ...current,
    ...patch,
    id: "default",
    updated_at: new Date().toISOString(),
  };

  mirrorSettingsToCache(next);

  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb
      .from("app_settings")
      .upsert(next, { onConflict: "id" })
      .select("*")
      .single();
    if (!error && data) {
      mirrorSettingsToCache(data);
    }
  }

  await syncWhatsappBrainSettings({
    agencyProfile: {
      name: next.agency_name,
      whatsapp: next.whatsapp_number,
      email: next.support_email,
      departureCity: next.departure_city,
      timings: next.helpline_timings,
    },
    botConfig: {
      tone: next.ai_tone,
      autoExtract: next.auto_extract,
      welcomeMsg: next.welcome_msg,
    },
  });

  return next;
}

/**
 * Sync Agency Profile, AI Tone & Live Packages cleanly to WhatsApp Cloud Brain
 */
export async function syncWhatsappBrainSettings({ packagesList, agencyProfile, botConfig } = {}) {
  try {
    const cached = getCachedAppSettings();
    const agency = agencyProfile || {
      name: cached.agency_name,
      whatsapp: cached.whatsapp_number,
      email: cached.support_email,
      departureCity: cached.departure_city,
      timings: cached.helpline_timings,
    };
    const bot = botConfig || {
      tone: cached.ai_tone,
      autoExtract: cached.auto_extract,
      welcomeMsg: cached.welcome_msg,
    };
    const res = await fetch("/api/whatsapp-config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "sync_settings",
        agencyProfile: agency,
        botConfig: bot,
        packagesList: Array.isArray(packagesList) ? packagesList : undefined,
      }),
    });
    return await res.json();
  } catch {
    return { ok: false };
  }
}
