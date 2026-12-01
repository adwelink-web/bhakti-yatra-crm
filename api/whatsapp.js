import {
  createServerSupabase,
  ensureWhatsappConfig,
  getServerRuntimeEnv,
  processInboundWhatsAppTurn,
} from "../server/whatsappCore.js";

function extractIncomingText(msg) {
  if (!msg || typeof msg !== "object") return "";
  if (msg.type === "text") return msg.text?.body || "";
  if (msg.type === "button") return msg.button?.text || "";
  if (msg.type === "interactive") {
    return msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || "";
  }
  if (msg.image?.caption) return msg.image.caption;
  if (msg.document?.caption) return msg.document.caption;
  if (msg.location) {
    const loc = [msg.location.name, msg.location.address].filter(Boolean).join(", ");
    return loc ? `Departure location: ${loc}` : "Shared location on WhatsApp";
  }
  return "Namaste! (Sent media message on WhatsApp)";
}

export async function handleWhatsappGet(request, overrideEnv = {}) {
  const url = new URL(request.url, "http://localhost");
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  const env = getServerRuntimeEnv(overrideEnv);
  const supabase = createServerSupabase(env);

  if (!supabase) {
    return new Response("Server database not configured", { status: 500 });
  }

  if (mode === "subscribe" && challenge) {
    try {
      const configRow = await ensureWhatsappConfig(supabase);
      if (token && token === configRow.verify_token) {
        await supabase
          .from("whatsapp_config")
          .update({
            webhook_verified: true,
            last_webhook_at: new Date().toISOString(),
            last_error: "",
            updated_at: new Date().toISOString(),
          })
          .eq("id", "default");

        return new Response(challenge, {
          status: 200,
          headers: { "Content-Type": "text/plain" },
        });
      }
      return new Response("Forbidden: Verify token mismatch", { status: 403 });
    } catch (err) {
      return new Response(err?.message || "Verification error", { status: 500 });
    }
  }

  return Response.json({
    ok: true,
    service: "Yatra Saathi WhatsApp Cloud Webhook",
    configured: Boolean(env.supabaseUrl && env.geminiKey),
  });
}

export async function handleWhatsappPost(request, overrideEnv = {}) {
  try {
    const body = await request.json();
    const env = getServerRuntimeEnv(overrideEnv);
    const supabase = createServerSupabase(env);

    if (!supabase) {
      return Response.json({ ok: false, error: "Supabase not configured on server" }, { status: 500 });
    }

    const configRow = await ensureWhatsappConfig(supabase);
    const entries = Array.isArray(body?.entry) ? body.entry : [];
    const results = [];

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const val = change?.value;
        if (!val) continue;

        // Ignore delivery/read status updates cleanly
        if (!Array.isArray(val.messages) || val.messages.length === 0) {
          continue;
        }

        await supabase
          .from("whatsapp_config")
          .update({
            webhook_verified: true,
            last_webhook_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", "default");

        const contacts = Array.isArray(val.contacts) ? val.contacts : [];

        for (const msg of val.messages) {
          if (!msg?.from) continue;
          const contactMatch = contacts.find((c) => c.wa_id === msg.from) || contacts[0];
          const contactName = contactMatch?.profile?.name || "";
          const userText = extractIncomingText(msg);

          const turnResult = await processInboundWhatsAppTurn({
            supabase,
            geminiKey: env.geminiKey,
            configRow,
            phone: msg.from,
            contactName,
            userText,
            waMessageId: msg.id || null,
            isSimulated: false,
          });
          results.push(turnResult);
        }
      }
    }

    return Response.json({ ok: true, processed: results.length, results });
  } catch (err) {
    console.error("[api/whatsapp] Webhook error:", err);
    return Response.json(
      { ok: false, error: err?.message || "Webhook processing failed" },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  return handleWhatsappGet(request);
}

export async function POST(request) {
  return handleWhatsappPost(request);
}
