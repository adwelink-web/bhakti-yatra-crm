import { useEffect, useRef, useState } from "react";
import { getCachedAppSettings, syncWhatsappBrainSettings } from "../services/databaseService";
import {
  AlertIcon,
  CheckCircleIcon,
  CloudIcon,
  LockIcon,
  PhoneIcon,
  RefreshIcon,
  SparklesIcon,
  TrashIcon,
  WhatsAppIcon,
  ZapIcon,
} from "./Icons";
import "./WhatsAppAgentTab.css";

function getCrmSyncPayload(packagesList = []) {
  const s = getCachedAppSettings();
  return {
    agencyProfile: {
      name: s.agency_name,
      whatsapp: s.whatsapp_number,
      email: s.support_email,
      departureCity: s.departure_city,
      timings: s.helpline_timings,
    },
    botConfig: {
      tone: s.ai_tone,
      autoExtract: s.auto_extract,
      welcomeMsg: s.welcome_msg,
    },
    packagesList,
  };
}

function formatWaTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

export default function WhatsAppAgentTab({
  packagesList = [],
  onReloadLeads,
  showToast,
}) {
  const [config, setConfig] = useState(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConnect, setSavingConnect] = useState(false);

  // Meta Graph API connection form
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [showReconnectForm, setShowReconnectForm] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  // Outbound live test message form
  const [testToPhone, setTestToPhone] = useState("");
  const [sendingTest, setSendingTest] = useState(false);

  // Live Inbox + Built-in Sandbox state
  const [sessions, setSessions] = useState([]);
  const [activePhone, setActivePhone] = useState("");
  const [messages, setMessages] = useState([]);
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [manualText, setManualText] = useState("");
  const [sendingManual, setSendingManual] = useState(false);

  // Dry-run AI WhatsApp Reply Preview (zero fake leads added to Supabase)
  const [previewPrompt, setPreviewPrompt] = useState("");
  const [previewOutput, setPreviewOutput] = useState(null);
  const [runningPreview, setRunningPreview] = useState(false);

  const chatEndRef = useRef(null);
  const activePhoneRef = useRef("");
  activePhoneRef.current = activePhone;

  const isLocalHost =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

  const webhookUrl =
    typeof window !== "undefined"
      ? isLocalHost
        ? "https://bhakti-yatra-crm.vercel.app/api/whatsapp"
        : `${window.location.origin}/api/whatsapp`
      : "https://bhakti-yatra-crm.vercel.app/api/whatsapp";

  const loadConfig = async (silent = false) => {
    if (!silent) setLoadingConfig(true);
    try {
      const res = await fetch("/api/whatsapp-config");
      const data = await res.json();
      if (data.ok && data.config) {
        setConfig(data.config);
        if (data.config.phoneNumberId && !phoneNumberId) {
          setPhoneNumberId(data.config.phoneNumberId);
        }
        if (data.config.wabaId && !wabaId) {
          setWabaId(data.config.wabaId);
        }
      }
    } catch {
      if (!silent) showToast("Unable to load WhatsApp configuration.");
    } finally {
      if (!silent) setLoadingConfig(false);
    }
  };

  const loadSessions = async (targetPhone = activePhoneRef.current, silent = false) => {
    if (!silent) setLoadingInbox(true);
    try {
      const qs = targetPhone ? `?phone=${encodeURIComponent(targetPhone)}` : "";
      const res = await fetch(`/api/whatsapp-sessions${qs}`);
      const data = await res.json();
      if (data.ok) {
        setSessions(data.sessions || []);
        setActivePhone(data.activePhone || "");
        setMessages(data.messages || []);
      }
    } catch {
      // silent background refresh failure ignored
    } finally {
      if (!silent) setLoadingInbox(false);
    }
  };

  useEffect(() => {
    loadConfig();
    loadSessions("");
    const timer = setInterval(() => {
      loadConfig(true);
      loadSessions(activePhoneRef.current, true);
    }, 10000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, activePhone]);

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied to clipboard.`);
    } catch {
      showToast("Copy failed — please select and copy manually.");
    }
  };

  const handleConnectSubmit = async (e) => {
    e.preventDefault();
    setSavingConnect(true);
    try {
      const sync = getCrmSyncPayload(packagesList);
      const res = await fetch("/api/whatsapp-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "connect",
          phoneNumberId,
          accessToken,
          wabaId,
          ...sync,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error || "Meta connection verification failed.");
        return;
      }
      setConfig(data.config);
      setAccessToken("");
      setShowReconnectForm(false);
      showToast(
        `WhatsApp Agent plugged in cleanly (${data.config.displayPhone || data.config.phoneNumberId}).`
      );
    } catch {
      showToast("Network error while connecting Meta Graph API.");
    } finally {
      setSavingConnect(false);
    }
  };

  const handleToggleGlobalAi = async () => {
    if (!config) return;
    const nextVal = !config.aiEnabled;
    try {
      const res = await fetch("/api/whatsapp-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_ai", aiEnabled: nextVal }),
      });
      const data = await res.json();
      if (data.ok && data.config) {
        setConfig(data.config);
        showToast(nextVal ? "WhatsApp AI Auto-Reply turned ON." : "WhatsApp AI Auto-Reply paused.");
      }
    } catch {
      showToast("Failed to update AI toggle.");
    }
  };

  const handleSyncBrain = async () => {
    const data = await syncWhatsappBrainSettings({ packagesList });
    if (data.ok && data.config) {
      setConfig(data.config);
      showToast(`Synced ${data.config.packagesCount} packages & AI persona to WhatsApp Agent.`);
    } else {
      showToast("Failed to sync CRM data to WhatsApp.");
    }
  };

  const handleRegenerateVerifyToken = async () => {
    try {
      const res = await fetch("/api/whatsapp-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "regenerate_verify_token" }),
      });
      const data = await res.json();
      if (data.ok && data.config) {
        setConfig(data.config);
        showToast("New Webhook Verify Token generated. Update it in Meta Portal.");
      }
    } catch {
      showToast("Failed to regenerate verify token.");
    }
  };

  const handleDisconnect = async () => {
    try {
      const res = await fetch("/api/whatsapp-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disconnect" }),
      });
      const data = await res.json();
      if (data.ok && data.config) {
        setConfig(data.config);
        setPhoneNumberId("");
        setWabaId("");
        setAccessToken("");
        setConfirmDisconnect(false);
        showToast("WhatsApp Cloud API disconnected.");
      }
    } catch {
      showToast("Disconnect request failed.");
    }
  };

  const handleSendTestMessage = async (e) => {
    e.preventDefault();
    if (!testToPhone.trim()) return;
    setSendingTest(true);
    try {
      const res = await fetch("/api/whatsapp-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_test", to: testToPhone }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error || "Meta refused test message.");
        return;
      }
      setTestToPhone("");
      showToast(`Test WhatsApp dispatched to +${data.to}.`);
      loadSessions(data.to);
    } catch {
      showToast("Failed to send test WhatsApp message.");
    } finally {
      setSendingTest(false);
    }
  };

  const handleSelectSession = (phone) => {
    setActivePhone(phone);
    loadSessions(phone);
  };

  const handleToggleThreadPause = async (session) => {
    if (!session) return;
    const nextPaused = !session.ai_paused;
    try {
      const res = await fetch("/api/whatsapp-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_pause",
          phone: session.phone,
          aiPaused: nextPaused,
        }),
      });
      const data = await res.json();
      if (data.ok && data.session) {
        setSessions((prev) =>
          prev.map((s) => (s.phone === session.phone ? data.session : s))
        );
        showToast(
          nextPaused
            ? `AI paused for +${session.phone} (Human Handoff active).`
            : `AI Agent resumed for +${session.phone}.`
        );
      }
    } catch {
      showToast("Could not update thread mode.");
    }
  };

  const handleSendManualReply = async (e) => {
    e.preventDefault();
    if (!activePhone || !manualText.trim()) return;
    setSendingManual(true);
    try {
      const res = await fetch("/api/whatsapp-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_manual",
          phone: activePhone,
          message: manualText,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error || "Failed to send manual WhatsApp reply.");
        return;
      }
      setManualText("");
      await loadSessions(activePhone, true);
      showToast(
        data.delivery?.localOnly
          ? "Saved in thread (Connect Meta API to send live to phone)."
          : "Reply sent on WhatsApp!"
      );
    } catch {
      showToast("Error dispatching reply.");
    } finally {
      setSendingManual(false);
    }
  };

  const handleRunPreview = async (e) => {
    e.preventDefault();
    if (!previewPrompt.trim()) return;
    setRunningPreview(true);
    try {
      const res = await fetch("/api/whatsapp-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "preview",
          message: previewPrompt,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error || "AI preview failed.");
        return;
      }
      setPreviewOutput({
        prompt: previewPrompt.trim(),
        reply: data.reply,
        source: data.aiSource,
      });
      setPreviewPrompt("");
      showToast("Live AI WhatsApp reply preview generated (no DB write).");
    } catch {
      showToast("Failed to run WhatsApp AI preview.");
    } finally {
      setRunningPreview(false);
    }
  };

  const handleDeleteSession = async (phone) => {
    if (!phone) return;
    try {
      const res = await fetch("/api/whatsapp-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_session", phone }),
      });
      const data = await res.json();
      if (data.ok) {
        showToast("WhatsApp chat thread deleted.");
        await loadSessions("");
      }
    } catch {
      showToast("Failed to delete chat thread.");
    }
  };

  const activeSession = sessions.find((s) => s.phone === activePhone) || null;
  const isConnected = Boolean(config?.connected);

  return (
    <div className="wa-page-wrapper">
      {/* ================= HERO PLUG & PLAY HEADER ================= */}
      <div className="wa-hero-banner">
        <div className="wa-hero-left">
          <div className={`wa-hero-icon ${isConnected ? "connected" : ""}`}>
            <WhatsAppIcon size={24} />
          </div>
          <div>
            <div className="wa-title-row">
              <h2>WhatsApp AI Agent Plugin</h2>
              <span className={`wa-conn-pill ${isConnected ? "live" : "pending"}`}>
                <span className="wa-dot" />
                {loadingConfig
                  ? "Checking..."
                  : isConnected
                    ? `Live · ${config.displayPhone || config.phoneNumberId}`
                    : "Ready to Plug In"}
              </span>
            </div>
            <p>
              Official Meta WhatsApp Cloud API connector — incoming messages trigger Yatra Saathi AI, build itineraries, and auto-capture CRM leads.
            </p>
          </div>
        </div>

        <div className="wa-hero-actions">
          <button
            type="button"
            className="btn-secondary wa-btn-compact"
            onClick={handleSyncBrain}
            title="Sync latest CRM packages, agency info and AI tone"
          >
            <RefreshIcon size={14} />
            <span>Sync CRM Brain ({config?.packagesCount ?? packagesList.length})</span>
          </button>

          <button
            type="button"
            className={`wa-ai-switch ${config?.aiEnabled !== false ? "on" : "off"}`}
            onClick={handleToggleGlobalAi}
          >
            <ZapIcon size={14} />
            <span>AI Auto-Reply: {config?.aiEnabled !== false ? "ON" : "PAUSED"}</span>
          </button>
        </div>
      </div>

      {/* ================= 2-STEP CONNECT & WEBHOOK CARDS ================= */}
      <div className="wa-setup-grid">
        {/* CARD 1: META CLOUD API PLUGIN */}
        <div className="wa-card">
          <div className="wa-card-header">
            <div className="wa-step-badge">Step 1</div>
            <div>
              <h3>Plug In Meta Cloud API</h3>
              <p>Enter credentials from developers.facebook.com → WhatsApp → API Setup</p>
            </div>
          </div>

          {isConnected && !showReconnectForm ? (
            <div className="wa-connected-box">
              <div className="wa-connected-meta">
                <div>
                  <span className="wa-meta-label">Verified Business Profile</span>
                  <strong>{config.verifiedName || "WhatsApp Business"}</strong>
                </div>
                <div>
                  <span className="wa-meta-label">Connected Number</span>
                  <strong>{config.displayPhone || config.phoneNumberId}</strong>
                </div>
                <div>
                  <span className="wa-meta-label">Phone Number ID</span>
                  <code>{config.phoneNumberId}</code>
                </div>
                <div>
                  <span className="wa-meta-label">Encrypted Token Vault</span>
                  <code>{config.tokenHint || "••••••••"} (AES-256)</code>
                </div>
              </div>

              {config.lastError && (
                <div className="wa-error-banner">
                  <AlertIcon size={15} />
                  <span>Last Meta API notice: {config.lastError}</span>
                </div>
              )}

              <form className="wa-test-send-form" onSubmit={handleSendTestMessage}>
                <input
                  type="tel"
                  className="crm-form-input"
                  placeholder="Test recipient number (e.g. 919876543210)"
                  value={testToPhone}
                  onChange={(e) => setTestToPhone(e.target.value)}
                />
                <button type="submit" className="btn-whatsapp" disabled={sendingTest}>
                  <WhatsAppIcon size={14} />
                  <span>{sendingTest ? "Sending..." : "Send Test Ping"}</span>
                </button>
              </form>

              <div className="wa-connected-footer">
                <button
                  type="button"
                  className="btn-secondary wa-btn-compact"
                  onClick={() => setShowReconnectForm(true)}
                >
                  Update Token / ID
                </button>
                <button
                  type="button"
                  className="btn-danger-outline wa-btn-compact"
                  onClick={() => setConfirmDisconnect(true)}
                >
                  Disconnect
                </button>
              </div>
            </div>
          ) : (
            <form className="wa-connect-form" onSubmit={handleConnectSubmit}>
              <div className="crm-form-group">
                <label>Phone Number ID *</label>
                <input
                  type="text"
                  className="crm-form-input"
                  required
                  placeholder="e.g. 498123456789012"
                  value={phoneNumberId}
                  onChange={(e) => setPhoneNumberId(e.target.value)}
                />
              </div>

              <div className="crm-form-group">
                <label>Permanent / System Access Token *</label>
                <div className="wa-token-input-row">
                  <input
                    type={showToken ? "text" : "password"}
                    className="crm-form-input"
                    required
                    placeholder="EAAG..."
                    value={accessToken}
                    onChange={(e) => setAccessToken(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-secondary wa-btn-compact"
                    onClick={() => setShowToken((s) => !s)}
                  >
                    {showToken ? "Hide" : "Show"}
                  </button>
                </div>
                <small className="wa-security-note">
                  <LockIcon size={11} /> Encrypted server-side with AES-256-GCM before storage; never readable from the browser.
                </small>
              </div>

              <div className="crm-form-group">
                <label>WhatsApp Business Account ID (Optional)</label>
                <input
                  type="text"
                  className="crm-form-input"
                  placeholder="WABA ID (optional)"
                  value={wabaId}
                  onChange={(e) => setWabaId(e.target.value)}
                />
              </div>

              <div className="wa-form-actions">
                {showReconnectForm && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowReconnectForm(false)}
                  >
                    Cancel
                  </button>
                )}
                <button type="submit" className="btn-whatsapp" disabled={savingConnect}>
                  <WhatsAppIcon size={15} />
                  <span>{savingConnect ? "Verifying with Meta..." : "Verify & Connect Agent"}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* CARD 2: PRE-WIRED WEBHOOK */}
        <div className="wa-card">
          <div className="wa-card-header">
            <div className="wa-step-badge secondary">Step 2</div>
            <div>
              <h3>Copy Webhook Into Meta</h3>
              <p>Paste these two fields in Meta App → WhatsApp → Configuration → Webhook</p>
            </div>
            <span className={`wa-webhook-pill ${config?.webhookVerified ? "ok" : "wait"}`}>
              {config?.webhookVerified ? (
                <>
                  <CheckCircleIcon size={13} />
                  <span>Webhook Verified</span>
                </>
              ) : (
                <>
                  <CloudIcon size={13} />
                  <span>Endpoint Ready</span>
                </>
              )}
            </span>
          </div>

          <div className="wa-webhook-fields">
            <div className="wa-copy-block">
              <label>Callback URL (HTTPS)</label>
              <div className="wa-copy-row">
                <code className="wa-copy-code">{webhookUrl}</code>
                <button
                  type="button"
                  className="btn-secondary wa-btn-compact"
                  onClick={() => copyText(webhookUrl, "Webhook Callback URL")}
                >
                  Copy URL
                </button>
              </div>
              {isLocalHost && (
                <small className="wa-hint-warn">
                  Localhost detected — Meta webhooks always require the live HTTPS Vercel URL above.
                </small>
              )}
            </div>

            <div className="wa-copy-block">
              <label>Verify Token</label>
              <div className="wa-copy-row">
                <code className="wa-copy-code">{config?.verifyToken || "Loading..."}</code>
                <button
                  type="button"
                  className="btn-secondary wa-btn-compact"
                  onClick={() => config?.verifyToken && copyText(config.verifyToken, "Verify Token")}
                >
                  Copy Token
                </button>
                <button
                  type="button"
                  className="btn-secondary wa-btn-compact"
                  onClick={handleRegenerateVerifyToken}
                  title="Generate a fresh Verify Token"
                >
                  <RefreshIcon size={13} />
                </button>
              </div>
            </div>

            <div className="wa-checklist-mini">
              <div>
                <strong>Webhook Field to Subscribe:</strong> <code>messages</code>
              </div>
              {config?.lastWebhookAt && (
                <div>
                  <strong>Last Meta Event:</strong>{" "}
                  {new Date(config.lastWebhookAt).toLocaleString("en-IN")}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ================= LIVE WHATSAPP CONVERSATIONS & SIMULATOR ================= */}
      <div className="wa-inbox-shell">
        <div className="wa-inbox-topbar">
          <div className="wa-inbox-heading">
            <SparklesIcon size={17} />
            <div>
              <h3>Live WhatsApp Conversations & AI Preview</h3>
              <p>
                Real WhatsApp conversations sync here live and capture enquiries automatically into All Leads.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn-secondary wa-btn-compact"
            onClick={() => loadSessions(activePhone)}
          >
            <RefreshIcon size={13} />
            <span>{loadingInbox ? "Syncing..." : "Refresh Inbox"}</span>
          </button>
        </div>

        {/* Dry-Run Live AI Preview Strip */}
        <form className="wa-sim-bar" onSubmit={handleRunPreview}>
          <span className="wa-sim-label">Test Live AI Reply:</span>
          <input
            type="text"
            className="crm-form-input wa-sim-input-msg"
            placeholder="Test any yatra question (preview only — will not add fake leads)..."
            value={previewPrompt}
            onChange={(e) => setPreviewPrompt(e.target.value)}
          />
          <button type="submit" className="btn-primary wa-btn-compact" disabled={runningPreview}>
            <ZapIcon size={14} />
            <span>{runningPreview ? "Generating..." : "Preview AI Reply"}</span>
          </button>
        </form>

        {previewOutput && (
          <div className="wa-preview-drawer">
            <div className="wa-preview-drawer-top">
              <strong>AI Reply Preview ({previewOutput.source}) — Prompt: "{previewOutput.prompt}"</strong>
              <button
                type="button"
                className="btn-icon-soft"
                onClick={() => setPreviewOutput(null)}
                aria-label="Close preview"
              >
                ✕
              </button>
            </div>
            <pre className="wa-preview-text">{previewOutput.reply}</pre>
          </div>
        )}

        <div className="wa-inbox-grid">
          {/* LEFT THREADS LIST */}
          <div className="wa-thread-list">
            {sessions.length === 0 ? (
              <div className="wa-empty-state">
                <WhatsAppIcon size={28} />
                <strong>No WhatsApp chats yet</strong>
                <span>Send a message to your connected number or run a quick test above!</span>
              </div>
            ) : (
              sessions.map((s) => (
                <button
                  key={s.phone}
                  type="button"
                  className={`wa-thread-item ${activePhone === s.phone ? "active" : ""}`}
                  onClick={() => handleSelectSession(s.phone)}
                >
                  <div className="wa-thread-avatar">
                    {(s.contact_name || "D").charAt(0).toUpperCase()}
                  </div>
                  <div className="wa-thread-meta">
                    <div className="wa-thread-row-top">
                      <strong>{s.contact_name || `+${s.phone}`}</strong>
                      <small>{formatWaTime(s.last_message_at)}</small>
                    </div>
                    <span className="wa-thread-phone">
                      <PhoneIcon size={11} /> +{s.phone}
                    </span>
                    <p className="wa-thread-preview">{s.last_message_preview || "Chat started"}</p>
                    <span className={`wa-mode-tag ${s.ai_paused ? "human" : "ai"}`}>
                      {s.ai_paused ? "Human Takeover" : "AI Auto-Pilot"}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* RIGHT MESSAGE STREAM */}
          <div className="wa-chat-pane">
            {activeSession ? (
              <>
                <div className="wa-chat-header">
                  <div>
                    <strong>{activeSession.contact_name || "WhatsApp Devotee"}</strong>
                    <span>+{activeSession.phone} · Lead Synced</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <button
                      type="button"
                      className={`wa-handoff-btn ${activeSession.ai_paused ? "paused" : ""}`}
                      onClick={() => handleToggleThreadPause(activeSession)}
                    >
                      {activeSession.ai_paused ? "Resume AI Auto-Reply" : "Pause AI (Human Reply)"}
                    </button>
                    <button
                      type="button"
                      className="btn-icon-soft danger"
                      onClick={() => handleDeleteSession(activeSession.phone)}
                      title="Delete Chat Thread"
                    >
                      <TrashIcon size={14} />
                    </button>
                  </div>
                </div>

                <div className="wa-chat-scroll">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`wa-msg-bubble ${m.direction === "inbound" ? "in" : "out"}`}
                    >
                      <div className="wa-msg-role">
                        {m.direction === "inbound"
                          ? activeSession.contact_name || "Devotee"
                          : m.sender_type === "agent"
                            ? "Team Coordinator"
                            : "Yatra Saathi AI"}
                        {m.metadata?.isSimulated && " · Simulator"}
                      </div>
                      <div className="wa-msg-body">{m.body}</div>
                      <div className="wa-msg-time">{formatWaTime(m.created_at)}</div>
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>

                <form className="wa-manual-reply-bar" onSubmit={handleSendManualReply}>
                  <input
                    type="text"
                    className="crm-form-input"
                    placeholder={
                      isConnected
                        ? `Reply as human coordinator to +${activeSession.phone}...`
                        : "Reply inside thread (connect Meta API above to deliver to phone)..."
                    }
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                  />
                  <button type="submit" className="btn-whatsapp" disabled={sendingManual}>
                    <WhatsAppIcon size={14} />
                    <span>{sendingManual ? "Sending..." : "Send"}</span>
                  </button>
                </form>
              </>
            ) : (
              <div className="wa-empty-chat">
                <WhatsAppIcon size={34} />
                <h4>Select a WhatsApp Conversation</h4>
                <p>
                  Devotee WhatsApp threads, AI-crafted itineraries, and manual human handoffs appear here in real time.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* STYLED CONFIRMATION MODAL FOR DISCONNECT */}
      {confirmDisconnect && (
        <div className="drawer-backdrop" onClick={() => setConfirmDisconnect(false)}>
          <div className="crm-modal-box" style={{ maxWidth: "400px" }} onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <h3 style={{ color: "var(--crm-danger)" }}>Disconnect WhatsApp API</h3>
              <button className="btn-icon-soft" onClick={() => setConfirmDisconnect(false)}>
                ✕
              </button>
            </div>
            <div className="crm-modal-body">
              <p style={{ fontSize: "0.9rem", color: "var(--crm-text-secondary)", lineHeight: 1.5, margin: 0 }}>
                Disconnect karne par <strong>Yatra Saathi AI</strong> aapke Meta WhatsApp number par auto-reply band kar dega. Existing chats aur leads safe rahengi.
              </p>
            </div>
            <div className="crm-modal-footer">
              <button className="btn-secondary" onClick={() => setConfirmDisconnect(false)}>
                Cancel
              </button>
              <button
                className="btn-primary"
                style={{ background: "var(--crm-danger)", borderColor: "var(--crm-danger)" }}
                onClick={handleDisconnect}
              >
                Confirm Disconnect
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
