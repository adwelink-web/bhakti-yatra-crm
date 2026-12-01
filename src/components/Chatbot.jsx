import { useEffect, useRef, useState } from "react";
import { askYatraPlanner } from "../services/aiService";
import { extractLeadFallback } from "../services/leadExtractor";
import {
  DEFAULT_APP_SETTINGS,
  fetchAppSettings,
  getCachedAppSettings,
  saveOrUpdateChatLead,
} from "../services/databaseService";
import { fetchPackages, getCachedPackages } from "../services/packageService";
import {
  CalendarIcon,
  MapPinIcon,
  ShieldIcon,
  SparklesIcon,
  TrashIcon,
  UserIcon,
  UsersIcon,
  WhatsAppIcon,
} from "./Icons";
import "./Chatbot.css";

function formatTime() {
  return new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

function FormattedText({ text }) {
  if (!text) return null;
  const lines = text.split("\n");
  return (
    <div>
      {lines.map((line, idx) => {
        if (!line.trim()) return <div key={idx} style={{ height: "6px" }} />;
        const parts = line.split(/(\*\*.*?\*\*)/g);
        const parsed = parts.map((part, pIdx) => {
          if (part.startsWith("**") && part.endsWith("**")) {
            return <strong key={pIdx} style={{ color: "#2B1808" }}>{part.slice(2, -2)}</strong>;
          }
          return part;
        });
        return <div key={idx} style={{ marginBottom: "3px" }}>{parsed}</div>;
      })}
    </div>
  );
}

function getInitialGreeting(settings) {
  const custom = settings?.welcome_msg;
  if (custom && !custom.includes("Main 'Yatra Saathi' hoon — aapka Devotional Travel Guide")) {
    return custom;
  }
  return DEFAULT_APP_SETTINGS.welcome_msg;
}

function TripPlanCard({ plan, agencyWhatsApp, onRequestBooking }) {
  const [selectedTier, setSelectedTier] = useState("standard");
  if (!plan) return null;

  const budget = plan.budget || {};
  const rawPrice =
    budget[selectedTier] || budget.standard || budget.economy || budget.vip || "Custom Quote";
  const activePrice = String(rawPrice).replace(/\s*\/\s*(person|vyakti|pax|head).*$/i, "").trim();
  const tierLabels = {
    economy: "Economy",
    standard: "Standard",
    vip: "VIP Darshan",
  };

  const originLabel = plan.originCity ? String(plan.originCity).replace(/^ex[\s:-]+/i, "").trim() : "";

  const handleShareWhatsApp = () => {
    const daysText = Array.isArray(plan.days)
      ? plan.days.map((d) => `• *${d.day} (${d.title}):* ${d.highlights}`).join("\n")
      : "";
    const msg =
      `🙏 *Custom AI Yatra Plan — ${plan.title || plan.destination}*\n\n` +
      `📍 *Route:* ${originLabel || "Flexible"} ➔ ${plan.destination}\n` +
      `⏱️ *Duration:* ${plan.duration || "Custom"}\n` +
      `👥 *Group:* ${plan.travellers || "Family"}\n` +
      `💰 *Selected Tier (${tierLabels[selectedTier]}):* ${activePrice} / person\n\n` +
      (daysText ? `*Day-by-Day Itinerary:*\n${daysText}\n\n` : "") +
      `Kripya is yatra plan ke liye final availability aur booking details share karein!`;

    const waNumber = String(agencyWhatsApp || "").replace(/\D/g, "");
    const targetUrl = waNumber
      ? `https://wa.me/${waNumber}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(targetUrl, "_blank");
  };

  const isClosedAlert =
    plan.seasonAlert && /closed|band|warning|kapat/i.test(plan.seasonAlert);

  return (
    <div className="yatra-plan-card">
      <div className="plan-card-header">
        <div className="plan-title-row">
          <span className="plan-ai-pill">
            <SparklesIcon size={11} /> AI Trip Plan
          </span>
          {plan.seniorFriendly && (
            <span className="plan-senior-pill">
              <ShieldIcon size={11} /> Senior-Friendly
            </span>
          )}
        </div>
        <h4>{plan.title || `${plan.destination} Yatra Plan`}</h4>
        <div className="plan-meta-row">
          {originLabel && (
            <span>
              <MapPinIcon size={11} /> Ex {originLabel}
            </span>
          )}
          {plan.duration && (
            <span>
              <CalendarIcon size={11} /> {plan.duration}
            </span>
          )}
          {plan.travellers && (
            <span>
              <UsersIcon size={11} /> {plan.travellers}
            </span>
          )}
        </div>
      </div>

      {plan.seasonAlert && (
        <div className={`plan-season-alert ${isClosedAlert ? "warn" : "info"}`}>
          <span>{isClosedAlert ? "⚠️" : "🌤️"}</span>
          <span>{plan.seasonAlert}</span>
        </div>
      )}

      {Array.isArray(plan.days) && plan.days.length > 0 && (
        <div className="plan-days-timeline">
          {plan.days.map((d, idx) => (
            <div key={idx} className="plan-day-row">
              <span className="plan-day-badge">{d.day}</span>
              <div className="plan-day-body">
                <strong>{d.title}</strong>
                <p>{d.highlights}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Interactive 3-Tier Budget Estimator */}
      <div className="plan-budget-box">
        <div className="plan-budget-tabs">
          {["economy", "standard", "vip"].map((tier) => (
            <button
              key={tier}
              type="button"
              className={`plan-tier-tab ${selectedTier === tier ? "active" : ""}`}
              onClick={() => setSelectedTier(tier)}
            >
              {tierLabels[tier]}
            </button>
          ))}
        </div>
        <div className="plan-budget-value-row">
          <span>Est. Cost ({tierLabels[selectedTier]})</span>
          <strong>
            {activePrice} <small>/ person</small>
          </strong>
        </div>
      </div>

      <div className="plan-card-actions">
        <button type="button" className="plan-btn-wa" onClick={handleShareWhatsApp}>
          <WhatsAppIcon size={13} />
          <span>WhatsApp Plan</span>
        </button>
        <button
          type="button"
          className="plan-btn-book"
          onClick={() =>
            onRequestBooking(
              `${plan.destination} (${tierLabels[selectedTier]} tier) book karne ke liye mujhe callback chahiye`
            )
          }
        >
          Confirm / Callback ↗
        </button>
      </div>
    </div>
  );
}

export default function Chatbot({ onSelectPackage }) {
  const [liveSettings, setLiveSettings] = useState(() => getCachedAppSettings());
  const [livePackages, setLivePackages] = useState(() => getCachedPackages());
  const [messages, setMessages] = useState(() => [
    {
      type: "bot",
      text: getInitialGreeting(getCachedAppSettings()),
      time: formatTime(),
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [savedLeadId, setSavedLeadId] = useState(null);
  const [tripContext, setTripContext] = useState({});
  const [activePlan, setActivePlan] = useState(null);
  const [chips, setChips] = useState([
    "Ayodhya + Kashi 4D Plan",
    "Kedarnath Kapat Status",
    "Senior Citizen Vaishno Devi",
    "💰 View Ready Packages",
  ]);

  const bodyRef = useRef(null);
  const chipsRef = useRef(null);
  const latestPlanRef = useRef(null);

  useEffect(() => {
    Promise.all([fetchAppSettings(), fetchPackages()]).then(([settings, pkgs]) => {
      if (settings) {
        setLiveSettings(settings);
        setMessages((curr) =>
          curr.length === 1 && curr[0].type === "bot"
            ? [{ ...curr[0], text: getInitialGreeting(settings) }]
            : curr
        );
      }
      if (Array.isArray(pkgs)) setLivePackages(pkgs);
    });
  }, []);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    chipsRef.current?.scrollTo({ left: 0, behavior: "smooth" });
  }, [chips]);

  const addMessage = (type, text, extra = {}) => {
    const msg = { type, text, time: formatTime(), id: `${Date.now()}-${Math.random()}`, ...extra };
    setMessages((curr) => [...curr, msg]);
    return msg;
  };

  const syncLeadFromPlanner = async (aiLead, allMessages) => {
    if (liveSettings.auto_extract === false) return;

    const fallback = extractLeadFallback(allMessages);
    const merged = {
      name: aiLead?.name || fallback?.name || tripContext.name || "",
      phone: aiLead?.phone || fallback?.phone || tripContext.phone || "",
      destination: aiLead?.destination || tripContext.destination || "",
      travellers: aiLead?.travellers || tripContext.travellers || "",
      preferred_date: aiLead?.preferred_date || tripContext.preferred_date || "",
      notes: aiLead?.notes || tripContext.notes || "",
    };

    if (merged.name || merged.phone || merged.destination) {
      setTripContext((prev) => ({
        ...prev,
        ...Object.fromEntries(Object.entries(merged).filter(([, v]) => v)),
      }));
    }

    if (merged.name || merged.phone) {
      const alreadyHadPhone = !!tripContext.phone;
      const saved = await saveOrUpdateChatLead(savedLeadId, merged);
      if (saved?.id) {
        setSavedLeadId(saved.id);
        if (merged.phone && !alreadyHadPhone) {
          addMessage(
            "bot",
            `Dhanyavaad${merged.name ? " " + merged.name + " ji" : ""} 🙏\n\nAapka trip plan aur contact details humari team ke paas save ho gayi hain. Humare yatra coordinator jald hi **${merged.phone}** par aapse sampark karenge!`
          );
        }
      }
    }
  };

  const handleSend = async (messageText) => {
    const query = (messageText || input).trim();
    if (!query || loading) return;

    setInput("");
    const userMsg = { type: "user", text: query, time: formatTime(), id: `${Date.now()}-${Math.random()}` };
    const history = [...messages, userMsg];
    setMessages(history);

    // Explicit trigger for ready package cards carousel
    if (/^(?:💰\s*)?(view ready packages|show packages|popular packages)$/i.test(query)) {
      setLoading(true);
      const freshPackages = await fetchPackages();
      setLivePackages(freshPackages);
      setLoading(false);
      addMessage(
        "bot",
        freshPackages.length > 0
          ? "Yeh hamare ready pilgrimage packages hain — kisi bhi card par tap karein custom plan aur route jaanne ke liye:"
          : "Abhi koi custom package catalog mein listed nahi hai — apni destination batayein, main aapke liye live custom plan taiyar karta hoon!",
        { showPackages: freshPackages.length > 0 }
      );
      setChips([
        "Custom Ayodhya Plan",
        "Delhi se Kedarnath Plan",
        "Senior Citizen Care",
        "Compare 3-Tier Budget",
      ]);
      return;
    }

    setLoading(true);
    try {
      const result = await askYatraPlanner(query, messages, tripContext);
      addMessage("bot", result.reply, { tripPlan: result.tripPlan });

      if (result.tripPlan) {
        setActivePlan(result.tripPlan);
        setTripContext((prev) => ({
          ...prev,
          destination: result.tripPlan.destination || prev.destination,
          originCity: result.tripPlan.originCity || prev.originCity,
          travellers: result.tripPlan.travellers || prev.travellers,
          duration: result.tripPlan.duration || prev.duration,
        }));
      }

      if (result.nextChips?.length) {
        setChips(result.nextChips);
      }

      syncLeadFromPlanner(result.capturedLead, [...history, { type: "bot", text: result.reply }]);
    } catch {
      addMessage("bot", "Kshama karein, network mein kuch samasya aayi. Kripya punah koshish karein.");
    } finally {
      setLoading(false);
    }
  };

  const selectTour = (tour) => {
    if (onSelectPackage) onSelectPackage(tour);
    handleSend(`${tour.name} ke liye day-by-day trip plan, current season status aur 3-tier budget batayein`);
  };

  const clearChat = () => {
    setSavedLeadId(null);
    setTripContext({});
    setActivePlan(null);
    setChips([
      "Ayodhya + Kashi 4D Plan",
      "Kedarnath Kapat Status",
      "Senior Citizen Vaishno Devi",
      "💰 View Ready Packages",
    ]);
    setMessages([
      {
        type: "bot",
        text: "Namaste! 🙏 Naya trip plan shuru karne ke liye apni destination, dates aur family members batayein.",
        time: formatTime(),
      },
    ]);
  };

  return (
    <div className="yatra-chat-card">
      {/* HEADER — 100% PURE PUBLIC INTERFACE */}
      <div className="yatra-chat-header">
        <div className="yatra-chat-brand">
          <div className="yatra-chat-avatar">
            ॐ
            <span className="online-pulse" title="Yatra Saathi AI Planner is online" />
          </div>
          <div className="yatra-chat-info">
            <h3>
              Yatra Saathi AI
              <span className="verified-badge">Trip Planner</span>
            </h3>
            <p>
              ● Online<span className="chat-subtitle-extra"> · Smart Yatra & Darshan Planner</span>
            </p>
          </div>
        </div>

        <div className="yatra-chat-actions">
          <button className="yatra-btn-icon" onClick={clearChat} title="New Trip / Clear Chat">
            <TrashIcon size={17} />
          </button>
        </div>
      </div>

      {/* LIVE ACTIVE TRIP CONTEXT STRIP (Appears once planning starts) */}
      {(activePlan || tripContext.destination) && (
        <div
          className="yatra-trip-ribbon"
          onClick={() => latestPlanRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
        >
          <div className="trip-ribbon-left">
            <SparklesIcon size={13} />
            <span className="trip-ribbon-text">
              <strong>{activePlan?.destination || tripContext.destination}</strong>
              {activePlan?.originCity ? ` · Ex ${String(activePlan.originCity).replace(/^ex[\s:-]+/i, "").trim()}` : ""}
              {activePlan?.duration ? ` · ${activePlan.duration}` : ""}
            </span>
          </div>
          {activePlan && <span className="trip-ribbon-cta">View Plan ↓</span>}
        </div>
      )}

      {/* CHAT LOG */}
      <div className="yatra-chat-body" ref={bodyRef}>
        {messages.map((msg, mIdx) => {
          const isLastPlan = msg.tripPlan && mIdx === messages.length - 1;
          return (
            <div
              key={msg.id || msg.time}
              className={`yatra-msg-row ${msg.type}`}
              ref={isLastPlan || msg.tripPlan ? latestPlanRef : undefined}
            >
              <div className="yatra-msg-avatar">
                {msg.type === "bot" ? "ॐ" : <UserIcon size={16} />}
              </div>
              <div className="yatra-msg-content">
                <div className="yatra-bubble">
                  <FormattedText text={msg.text} />

                  {msg.tripPlan && (
                    <TripPlanCard
                      plan={msg.tripPlan}
                      agencyWhatsApp={liveSettings.whatsapp_number}
                      onRequestBooking={(text) => handleSend(text)}
                    />
                  )}

                  {msg.showPackages && (
                    <div className="yatra-mini-packages">
                      {livePackages.map((tour) => (
                        <div key={tour.id} className="yatra-mini-card" onClick={() => selectTour(tour)}>
                          <div className="yatra-mini-top">
                            <span className="yatra-mini-icon">{tour.icon}</span>
                            <div>
                              <strong>{tour.name}</strong>
                              <div className="yatra-mini-meta">{tour.days}</div>
                            </div>
                          </div>
                          <div className="yatra-mini-bottom">
                            <span className="yatra-mini-price">{tour.price}</span>
                            <span className="yatra-mini-btn">Plan Trip ↗</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <span className="yatra-msg-time">{msg.time}</span>
              </div>
            </div>
          );
        })}
        {loading && (
          <div className="yatra-msg-row bot">
            <div className="yatra-msg-avatar">ॐ</div>
            <div className="yatra-msg-content">
              <div className="yatra-typing-bubble">
                <span className="yatra-dot" /><span className="yatra-dot" /><span className="yatra-dot" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* CHIPS */}
      <div className="yatra-chips-container" ref={chipsRef}>
        {chips.map((chip, idx) => (
          <button
            key={`${idx}-${chip}`}
            type="button"
            className="yatra-chip"
            onClick={(e) => {
              e.currentTarget.blur();
              handleSend(chip);
            }}
          >
            {chip}
          </button>
        ))}
      </div>

      {/* COMPOSER */}
      <div className="yatra-chat-footer">
        <form className="yatra-input-wrapper" onSubmit={(e) => { e.preventDefault(); handleSend(); }}>
          <input
            id="yatra-chat-input"
            name="yatra-chat-input"
            className="yatra-input-field"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Apna yatra sawaal poochiye..."
            aria-label="Ask Yatra Saathi"
          />
          <button type="submit" className="yatra-send-btn" disabled={!input.trim() || loading} aria-label="Send message">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" />
            </svg>
          </button>
        </form>
        <div className="yatra-footer-caption">
          <span>✦ Yatra Saathi AI Trip Planner</span> · <span>Har Har Mahadev 🙏</span>
        </div>
      </div>
    </div>
  );
}
