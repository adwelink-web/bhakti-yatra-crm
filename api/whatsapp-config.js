import crypto from "node:crypto";
import {
  createServerSupabase,
  decryptSecret,
  encryptSecret,
  ensureWhatsappConfig,
  fetchMetaPhoneProfile,
  getServerRuntimeEnv,
  makeTokenHint,
  normalizePhoneDigits,
  previewWhatsAppAgentReply,
  sanitizePublicConfig,
  sendMetaWhatsAppText,
} from "../server/whatsappCore.js";
import { INITIAL_PACKAGES } from "../shared/yatraBrain.js";

export async function handleWhatsappConfigGet(request, overrideEnv = {}) {
  try {
    const env = getServerRuntimeEnv(overrideEnv);
    const supabase = createServerSupabase(env);
    if (!supabase) {
      return Response.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
    }

    const row = await ensureWhatsappConfig(supabase);
    return Response.json({
      ok: true,
      config: sanitizePublicConfig(row),
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err?.message || "Failed to load WhatsApp configuration" },
      { status: 500 }
    );
  }
}

export async function handleWhatsappConfigPost(request, overrideEnv = {}) {
  try {
    const body = await request.json();
    const env = getServerRuntimeEnv(overrideEnv);
    const supabase = createServerSupabase(env);
    if (!supabase) {
      return Response.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
    }

    const current = await ensureWhatsappConfig(supabase);
    const action = body?.action || "";

    if (action === "connect") {
      const phoneNumberId = String(body.phoneNumberId || "").trim();
      const accessToken = String(body.accessToken || "").trim();
      const wabaId = String(body.wabaId || "").trim();

      if (!phoneNumberId || !accessToken) {
        return Response.json(
          { ok: false, error: "Phone Number ID and Permanent Access Token are required." },
          { status: 400 }
        );
      }

      const profile = await fetchMetaPhoneProfile(phoneNumberId, accessToken);
      if (!profile.ok) {
        return Response.json({ ok: false, error: profile.error }, { status: 400 });
      }

      const tokenCipher = encryptSecret(accessToken, env.geminiKey);
      const tokenHint = makeTokenHint(accessToken);

      const agency = body.agencyProfile || {};
      const bot = body.botConfig || {};
      const pkgs = Array.isArray(body.packagesList) && body.packagesList.length > 0
        ? body.packagesList
        : current.packages_snapshot?.length > 0
          ? current.packages_snapshot
          : INITIAL_PACKAGES;

      const { data: updated, error } = await supabase
        .from("whatsapp_config")
        .update({
          phone_number_id: profile.id,
          waba_id: wabaId,
          display_phone: profile.displayPhone || profile.id,
          verified_name: profile.verifiedName || "WhatsApp Business",
          token_cipher: tokenCipher,
          token_hint: tokenHint,
          ai_enabled: true,
          last_error: "",
          agency_name: agency.name || current.agency_name,
          departure_city: agency.departureCity || current.departure_city,
          helpline_timings: agency.timings || current.helpline_timings,
          ai_tone: bot.tone || current.ai_tone,
          packages_snapshot: pkgs,
          updated_at: new Date().toISOString(),
        })
        .eq("id", "default")
        .select("*")
        .single();

      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }

      // Auto-sync official WhatsApp number to app_settings if blank
      if (profile.displayPhone) {
        const cleanDigits = profile.displayPhone.replace(/\D/g, "");
        if (cleanDigits) {
          const { data: appRow } = await supabase
            .from("app_settings")
            .select("whatsapp_number")
            .eq("id", "default")
            .maybeSingle();
          if (!appRow?.whatsapp_number) {
            await supabase
              .from("app_settings")
              .upsert(
                { id: "default", whatsapp_number: cleanDigits, updated_at: new Date().toISOString() },
                { onConflict: "id" }
              );
          }
        }
      }

      return Response.json({ ok: true, config: sanitizePublicConfig(updated), metaProfile: profile });
    }

    if (action === "toggle_ai") {
      const { data: updated, error } = await supabase
        .from("whatsapp_config")
        .update({
          ai_enabled: Boolean(body.aiEnabled),
          updated_at: new Date().toISOString(),
        })
        .eq("id", "default")
        .select("*")
        .single();

      if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
      return Response.json({ ok: true, config: sanitizePublicConfig(updated) });
    }

    if (action === "sync_settings") {
      const agency = body.agencyProfile || {};
      const bot = body.botConfig || {};
      const pkgs = Array.isArray(body.packagesList) && body.packagesList.length > 0
        ? body.packagesList
        : INITIAL_PACKAGES;

      const { data: updated, error } = await supabase
        .from("whatsapp_config")
        .update({
          agency_name: agency.name || current.agency_name,
          departure_city: agency.departureCity || current.departure_city,
          helpline_timings: agency.timings || current.helpline_timings,
          ai_tone: bot.tone || current.ai_tone,
          packages_snapshot: pkgs,
          updated_at: new Date().toISOString(),
        })
        .eq("id", "default")
        .select("*")
        .single();

      if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
      return Response.json({ ok: true, config: sanitizePublicConfig(updated) });
    }

    if (action === "regenerate_verify_token") {
      const freshToken = `yatra-${crypto.randomBytes(10).toString("hex")}`;
      const { data: updated, error } = await supabase
        .from("whatsapp_config")
        .update({
          verify_token: freshToken,
          webhook_verified: false,
          updated_at: new Date().toISOString(),
        })
        .eq("id", "default")
        .select("*")
        .single();

      if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
      return Response.json({ ok: true, config: sanitizePublicConfig(updated) });
    }

    if (action === "disconnect") {
      const { data: updated, error } = await supabase
        .from("whatsapp_config")
        .update({
          phone_number_id: "",
          waba_id: "",
          display_phone: "",
          verified_name: "",
          token_cipher: "",
          token_hint: "",
          webhook_verified: false,
          last_error: "",
          updated_at: new Date().toISOString(),
        })
        .eq("id", "default")
        .select("*")
        .single();

      if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
      return Response.json({ ok: true, config: sanitizePublicConfig(updated) });
    }

    if (action === "send_test") {
      const accessToken = decryptSecret(current.token_cipher, env.geminiKey);
      if (!current.phone_number_id || !accessToken) {
        return Response.json(
          { ok: false, error: "Connect your Meta Phone Number ID & Access Token first." },
          { status: 400 }
        );
      }

      const toPhone = normalizePhoneDigits(body.to);
      if (!toPhone || toPhone.length < 10) {
        return Response.json({ ok: false, error: "Enter a valid WhatsApp recipient number." }, { status: 400 });
      }

      const textBody =
        String(body.message || "").trim() ||
        `Namaste! 🙏 *${current.agency_name}* ka Yatra Saathi AI WhatsApp Agent live connect ho gaya hai. Aap apni Agli Teerth Yatra ke baare mein yahan seedha poochh sakte hain!`;

      const sent = await sendMetaWhatsAppText({
        phoneNumberId: current.phone_number_id,
        accessToken,
        to: toPhone,
        body: textBody,
      });

      if (!sent.ok) {
        return Response.json({ ok: false, error: sent.error }, { status: 400 });
      }

      const nowIso = new Date().toISOString();
      await supabase.from("whatsapp_sessions").upsert(
        {
          phone: toPhone,
          contact_name: "Test Devotee",
          last_message_preview: textBody.slice(0, 140),
          last_message_at: nowIso,
        },
        { onConflict: "phone" }
      );
      await supabase.from("whatsapp_messages").insert([
        {
          phone: toPhone,
          direction: "outbound",
          sender_type: "agent",
          body: textBody,
          wa_message_id: sent.waMessageId || null,
          metadata: { isTest: true },
        },
      ]);

      return Response.json({ ok: true, waMessageId: sent.waMessageId, to: toPhone });
    }

    if (action === "simulate" || action === "preview") {
      const userText = String(body.message || "").trim();
      if (!userText) {
        return Response.json({ ok: false, error: "Message text is required" }, { status: 400 });
      }

      const previewRes = await previewWhatsAppAgentReply({
        supabase,
        geminiKey: env.geminiKey,
        configRow: current,
        userText,
      });

      return Response.json(previewRes);
    }

    return Response.json({ ok: false, error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err?.message || "Failed to update WhatsApp config" },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  return handleWhatsappConfigGet(request);
}

export async function POST(request) {
  return handleWhatsappConfigPost(request);
}
