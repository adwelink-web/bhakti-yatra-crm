import {
  createServerSupabase,
  decryptSecret,
  ensureWhatsappConfig,
  getServerRuntimeEnv,
  normalizePhoneDigits,
  sendMetaWhatsAppText,
} from "../server/whatsappCore.js";

export async function handleWhatsappSessionsGet(request, overrideEnv = {}) {
  try {
    const url = new URL(request.url, "http://localhost");
    const phoneParam = url.searchParams.get("phone");

    const env = getServerRuntimeEnv(overrideEnv);
    const supabase = createServerSupabase(env);
    if (!supabase) {
      return Response.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
    }

    const { data: sessions, error: sessErr } = await supabase
      .from("whatsapp_sessions")
      .select("*")
      .order("last_message_at", { ascending: false })
      .limit(35);

    if (sessErr) {
      return Response.json({ ok: false, error: sessErr.message }, { status: 500 });
    }

    let messages = [];
    const targetPhone = phoneParam
      ? normalizePhoneDigits(phoneParam)
      : sessions?.[0]?.phone || "";

    if (targetPhone) {
      const { data: msgRows, error: msgErr } = await supabase
        .from("whatsapp_messages")
        .select("*")
        .eq("phone", targetPhone)
        .order("created_at", { ascending: true })
        .limit(80);

      if (!msgErr && Array.isArray(msgRows)) {
        messages = msgRows;
      }
    }

    return Response.json({
      ok: true,
      sessions: sessions || [],
      activePhone: targetPhone,
      messages,
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err?.message || "Failed to load WhatsApp conversations" },
      { status: 500 }
    );
  }
}

export async function handleWhatsappSessionsPost(request, overrideEnv = {}) {
  try {
    const body = await request.json();
    const env = getServerRuntimeEnv(overrideEnv);
    const supabase = createServerSupabase(env);
    if (!supabase) {
      return Response.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
    }

    const action = body?.action || "";
    const phone = normalizePhoneDigits(body?.phone);
    if (!phone) {
      return Response.json({ ok: false, error: "Valid phone is required" }, { status: 400 });
    }

    if (action === "toggle_pause") {
      const { data: updated, error } = await supabase
        .from("whatsapp_sessions")
        .update({ ai_paused: Boolean(body.aiPaused) })
        .eq("phone", phone)
        .select("*")
        .single();

      if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
      return Response.json({ ok: true, session: updated });
    }

    if (action === "delete_session") {
      const { error } = await supabase
        .from("whatsapp_sessions")
        .delete()
        .eq("phone", phone);

      if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
      return Response.json({ ok: true, deletedPhone: phone });
    }

    if (action === "send_manual") {
      const messageText = String(body.message || "").trim();
      if (!messageText) {
        return Response.json({ ok: false, error: "Message text is required" }, { status: 400 });
      }

      const configRow = await ensureWhatsappConfig(supabase);
      const accessToken = decryptSecret(configRow.token_cipher, env.geminiKey);

      let delivery = { ok: true, waMessageId: null, localOnly: false };
      if (configRow.phone_number_id && accessToken) {
        delivery = await sendMetaWhatsAppText({
          phoneNumberId: configRow.phone_number_id,
          accessToken,
          to: phone,
          body: messageText,
        });
        if (!delivery.ok) {
          return Response.json({ ok: false, error: delivery.error }, { status: 400 });
        }
      } else {
        delivery.localOnly = true;
      }

      const nowIso = new Date().toISOString();
      await supabase.from("whatsapp_messages").insert([
        {
          phone,
          direction: "outbound",
          sender_type: "agent",
          body: messageText,
          wa_message_id: delivery.waMessageId || null,
          metadata: { localOnly: delivery.localOnly },
        },
      ]);

      await supabase
        .from("whatsapp_sessions")
        .update({
          last_message_preview: messageText.slice(0, 140),
          last_message_at: nowIso,
        })
        .eq("phone", phone);

      return Response.json({ ok: true, delivery });
    }

    return Response.json({ ok: false, error: "Unknown session action" }, { status: 400 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err?.message || "Failed to update WhatsApp session" },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  return handleWhatsappSessionsGet(request);
}

export async function POST(request) {
  return handleWhatsappSessionsPost(request);
}
