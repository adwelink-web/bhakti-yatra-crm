import { useEffect, useState } from "react";
import {
  clearAllCloudLeads,
  DEFAULT_APP_SETTINGS,
  fetchAppSettings,
  getCachedAppSettings,
  getStorageInfo,
  importLeadsToCloud,
  saveAppSettings,
} from "../services/databaseService";
import { importPackagesToCloud, resetPackages } from "../services/packageService";
import {
  AlertIcon,
  BuildingIcon,
  DatabaseIcon,
  DownloadIcon,
  LockIcon,
  PackageIcon,
  RefreshIcon,
  SettingsIcon,
  ShieldIcon,
  SparklesIcon,
  UploadIcon,
  ZapIcon,
} from "./Icons";
import "./SettingsTab.css";

export default function SettingsTab({
  leads = [],
  packagesList = [],
  onReloadData,
  showToast,
  onLockDashboard,
}) {
  // 1. PIN Management State
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPinText, setShowPinText] = useState(false);
  const activeSavedPin = localStorage.getItem("yatra_admin_pin") || "1234";

  // 2. Agency Profile & AI Settings synced live with Supabase app_settings
  const [agencyProfile, setAgencyProfile] = useState(() => {
    const cached = getCachedAppSettings();
    return {
      name: cached.agency_name,
      whatsapp: cached.whatsapp_number,
      email: cached.support_email,
      departureCity: cached.departure_city,
      timings: cached.helpline_timings,
    };
  });

  const [botConfig, setBotConfig] = useState(() => {
    const cached = getCachedAppSettings();
    return {
      tone: cached.ai_tone,
      autoExtract: cached.auto_extract,
      welcomeMsg: cached.welcome_msg,
    };
  });

  useEffect(() => {
    fetchAppSettings().then((s) => {
      if (!s) return;
      setAgencyProfile({
        name: s.agency_name || DEFAULT_APP_SETTINGS.agency_name,
        whatsapp: s.whatsapp_number || "",
        email: s.support_email || "",
        departureCity: s.departure_city || DEFAULT_APP_SETTINGS.departure_city,
        timings: s.helpline_timings || DEFAULT_APP_SETTINGS.helpline_timings,
      });
      setBotConfig({
        tone: s.ai_tone || "bhakt",
        autoExtract: s.auto_extract !== false,
        welcomeMsg: s.welcome_msg || DEFAULT_APP_SETTINGS.welcome_msg,
      });
    });
  }, []);

  // Active section filter
  const [activeSection, setActiveSection] = useState("all");

  // Styled Confirmation Modal state (replaces window.confirm)
  const [confirmAction, setConfirmAction] = useState(null); // "clearLeads" | "resetPackages" | "factoryReset" | null

  const storageInfo = getStorageInfo();

  // Handler: Update Admin PIN
  const handleUpdatePin = (e) => {
    e.preventDefault();
    if (currentPin !== activeSavedPin) {
      showToast("Incorrect current PIN! Please enter your valid security PIN.");
      return;
    }
    if (newPin.length !== 4 || !/^\d{4}$/.test(newPin)) {
      showToast("New PIN must be exactly 4 numeric digits.");
      return;
    }
    if (newPin !== confirmPin) {
      showToast("New PIN and Confirm PIN do not match.");
      return;
    }

    localStorage.setItem("yatra_admin_pin", newPin);
    setCurrentPin("");
    setNewPin("");
    setConfirmPin("");
    showToast("Admin access PIN updated successfully.");
  };

  // Handler: Save Agency Profile live to Supabase
  const handleSaveAgencyProfile = async (e) => {
    e.preventDefault();
    await saveAppSettings({
      agency_name: agencyProfile.name,
      whatsapp_number: agencyProfile.whatsapp,
      support_email: agencyProfile.email,
      departure_city: agencyProfile.departureCity,
      helpline_timings: agencyProfile.timings,
    });
    showToast("Agency profile saved live to Supabase.");
  };

  // Handler: Save Bot Config live to Supabase
  const handleSaveBotConfig = async (e) => {
    e.preventDefault();
    await saveAppSettings({
      ai_tone: botConfig.tone,
      auto_extract: botConfig.autoExtract,
      welcome_msg: botConfig.welcomeMsg,
    });
    showToast("AI Assistant preferences saved & synced live.");
  };

  // Handler: Export Backup JSON
  const handleDownloadBackup = () => {
    const backupData = {
      app: "Yatra Saathi CRM",
      version: "2.0",
      exportedAt: new Date().toISOString(),
      leads,
      packages: packagesList,
      agency: agencyProfile,
      bot: botConfig,
    };

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupData, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `yatra_saathi_crm_backup_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast("CRM backup JSON downloaded.");
  };

  // Handler: Import Backup JSON
  const handleImportBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const parsed = JSON.parse(event.target?.result);
        if (parsed.leads && Array.isArray(parsed.leads)) {
          await importLeadsToCloud(parsed.leads);
        }
        if (parsed.packages && Array.isArray(parsed.packages)) {
          await importPackagesToCloud(parsed.packages);
        }
        if (parsed.agency || parsed.bot) {
          const nextSettings = {
            ...(parsed.agency
              ? {
                  agency_name: parsed.agency.name || DEFAULT_APP_SETTINGS.agency_name,
                  whatsapp_number: parsed.agency.whatsapp || "",
                  support_email: parsed.agency.email || "",
                  departure_city: parsed.agency.departureCity || DEFAULT_APP_SETTINGS.departure_city,
                  helpline_timings: parsed.agency.timings || DEFAULT_APP_SETTINGS.helpline_timings,
                }
              : {}),
            ...(parsed.bot
              ? {
                  ai_tone: parsed.bot.tone || "bhakt",
                  auto_extract: parsed.bot.autoExtract !== false,
                  welcome_msg: parsed.bot.welcomeMsg || DEFAULT_APP_SETTINGS.welcome_msg,
                }
              : {}),
          };
          await saveAppSettings(nextSettings);
          if (parsed.agency) setAgencyProfile(parsed.agency);
          if (parsed.bot) setBotConfig(parsed.bot);
        }
        showToast("Backup restored cleanly into live Supabase DB.");
        if (onReloadData) onReloadData();
      } catch {
        showToast("Invalid JSON file. Please upload a valid CRM backup.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const executeConfirmedAction = async () => {
    if (confirmAction === "clearLeads") {
      await clearAllCloudLeads();
      showToast("All leads wiped cleanly from Supabase Cloud DB.");
      if (onReloadData) onReloadData();
    } else if (confirmAction === "resetPackages") {
      await resetPackages();
      showToast("Standard pilgrimage packages restored in Supabase.");
      if (onReloadData) onReloadData();
    } else if (confirmAction === "factoryReset") {
      await Promise.all([
        clearAllCloudLeads(),
        resetPackages(),
        saveAppSettings(DEFAULT_APP_SETTINGS),
      ]);
      localStorage.removeItem("yatra_admin_pin");
      showToast("CRM & Cloud tables reset to clean defaults.");
      if (onReloadData) onReloadData();
    }
    setConfirmAction(null);
  };

  return (
    <div className="settings-page-wrapper">
      {/* Top Banner / Summary Header */}
      <div className="settings-header-banner">
        <div className="settings-header-info">
          <h2>
            <SettingsIcon size={20} className="header-title-icon" />
            <span>System & Agency Settings</span>
          </h2>
          <p>Manage administrator security, agency branding, AI trip planner settings, and CRM backups.</p>
        </div>
        <div className="settings-header-actions">
          <button className="btn-lock-session" onClick={onLockDashboard} title="Lock Admin Session">
            <LockIcon size={15} />
            <span>Lock Dashboard</span>
          </button>
        </div>
      </div>

      {/* Quick Navigation Filter Pills (Equal Height SVG Pills) */}
      <div className="settings-nav-pills">
        <button
          className={`settings-nav-pill ${activeSection === "all" ? "active" : ""}`}
          onClick={() => setActiveSection("all")}
        >
          <span>All Settings</span>
        </button>
        <button
          className={`settings-nav-pill ${activeSection === "security" ? "active" : ""}`}
          onClick={() => setActiveSection("security")}
        >
          <ShieldIcon size={14} />
          <span>Security PIN</span>
        </button>
        <button
          className={`settings-nav-pill ${activeSection === "agency" ? "active" : ""}`}
          onClick={() => setActiveSection("agency")}
        >
          <BuildingIcon size={14} />
          <span>Agency Profile</span>
        </button>
        <button
          className={`settings-nav-pill ${activeSection === "ai" ? "active" : ""}`}
          onClick={() => setActiveSection("ai")}
        >
          <SparklesIcon size={14} />
          <span>AI Persona</span>
        </button>
        <button
          className={`settings-nav-pill ${activeSection === "backup" ? "active" : ""}`}
          onClick={() => setActiveSection("backup")}
        >
          <DatabaseIcon size={14} />
          <span>Backup & Reset</span>
        </button>
      </div>

      {/* Grid Layout of Settings Cards */}
      <div className="settings-grid">
        {/* ================= CARD 1: SECURITY & ADMIN PIN ================= */}
        {(activeSection === "all" || activeSection === "security") && (
          <div className="settings-card-pro">
            <div className="settings-card-pro-header">
              <div className="settings-card-pro-title">
                <span className="card-pro-icon">
                  <ShieldIcon size={18} />
                </span>
                <div>
                  <h4>Admin Security & Access PIN</h4>
                  <p>Update administrator dashboard login PIN (Default: 1234)</p>
                </div>
              </div>
              <span className={`status-badge ${activeSavedPin === "1234" ? "badge-warning" : "badge-success"}`}>
                <span className={`badge-dot ${activeSavedPin === "1234" ? "amber" : "green"}`} />
                {activeSavedPin === "1234" ? "Default PIN Active" : "Custom PIN Protected"}
              </span>
            </div>

            <form onSubmit={handleUpdatePin} className="settings-card-body">
              <div className="settings-form-row">
                <div className="form-group-pro">
                  <label>Current PIN *</label>
                  <input
                    type={showPinText ? "text" : "password"}
                    maxLength={4}
                    placeholder="Enter current PIN"
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ""))}
                    required
                    className="input-pro"
                  />
                </div>
                <div className="form-group-pro">
                  <label>New 4-Digit PIN *</label>
                  <input
                    type={showPinText ? "text" : "password"}
                    maxLength={4}
                    placeholder="e.g. 5678"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                    required
                    className="input-pro"
                  />
                </div>
                <div className="form-group-pro">
                  <label>Confirm New PIN *</label>
                  <input
                    type={showPinText ? "text" : "password"}
                    maxLength={4}
                    placeholder="Confirm new PIN"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
                    required
                    className="input-pro"
                  />
                </div>
              </div>

              <div className="settings-pin-helper">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={showPinText}
                    onChange={(e) => setShowPinText(e.target.checked)}
                  />
                  <span>Show PIN digits</span>
                </label>
                <span className="helper-hint">Only numeric characters allowed (0-9)</span>
              </div>

              <div className="settings-card-footer">
                <button type="submit" className="btn-pro-primary">
                  Update Security PIN
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ================= CARD 2: AGENCY PROFILE ================= */}
        {(activeSection === "all" || activeSection === "agency") && (
          <div className="settings-card-pro">
            <div className="settings-card-pro-header">
              <div className="settings-card-pro-title">
                <span className="card-pro-icon">
                  <BuildingIcon size={18} />
                </span>
                <div>
                  <h4>Agency Profile & Devotee Helpdesk</h4>
                  <p>In-app branding, official WhatsApp support, and helpline details</p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveAgencyProfile} className="settings-card-body">
              <div className="settings-grid-2col">
                <div className="form-group-pro">
                  <label>Agency / Organization Name</label>
                  <input
                    type="text"
                    value={agencyProfile.name}
                    onChange={(e) => setAgencyProfile({ ...agencyProfile, name: e.target.value })}
                    className="input-pro"
                    placeholder="e.g. Bhakti Yatra Tours & Travels"
                    required
                  />
                </div>
                <div className="form-group-pro">
                  <label>Official WhatsApp Number (With Country Code)</label>
                  <input
                    type="tel"
                    value={agencyProfile.whatsapp}
                    onChange={(e) => setAgencyProfile({ ...agencyProfile, whatsapp: e.target.value.replace(/[^\d+]/g, "") })}
                    className="input-pro"
                    placeholder="e.g. 9198... (with country code)"
                  />
                </div>
              </div>

              <div className="settings-grid-2col" style={{ marginTop: "12px" }}>
                <div className="form-group-pro">
                  <label>Official Support Email</label>
                  <input
                    type="email"
                    value={agencyProfile.email}
                    onChange={(e) => setAgencyProfile({ ...agencyProfile, email: e.target.value })}
                    className="input-pro"
                    placeholder="darshan@bhaktiyatra.in"
                  />
                </div>
                <div className="form-group-pro">
                  <label>Default Departure Hub / City</label>
                  <input
                    type="text"
                    value={agencyProfile.departureCity}
                    onChange={(e) => setAgencyProfile({ ...agencyProfile, departureCity: e.target.value })}
                    className="input-pro"
                    placeholder="e.g. New Delhi / Haridwar"
                  />
                </div>
              </div>

              <div className="form-group-pro" style={{ marginTop: "12px" }}>
                <label>Devotee Helpline Hours</label>
                <input
                  type="text"
                  value={agencyProfile.timings}
                  onChange={(e) => setAgencyProfile({ ...agencyProfile, timings: e.target.value })}
                  className="input-pro"
                  placeholder="06:00 AM - 10:00 PM (All 7 Days)"
                />
              </div>

              <div className="settings-card-footer">
                <button type="submit" className="btn-pro-primary">
                  Save Agency Profile
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ================= CARD 3: AI YATRA SAATHI SETTINGS ================= */}
        {(activeSection === "all" || activeSection === "ai") && (
          <div className="settings-card-pro">
            <div className="settings-card-pro-header">
              <div className="settings-card-pro-title">
                <span className="card-pro-icon">
                  <SparklesIcon size={18} />
                </span>
                <div>
                  <h4>AI Assistant & Persona Settings</h4>
                  <p>Configure planner tone, initial greeting, and automated lead capture</p>
                </div>
              </div>
              <span className="status-badge badge-model">
                <ZapIcon size={12} />
                <span>Gemini AI Planner Active</span>
              </span>
            </div>

            <form onSubmit={handleSaveBotConfig} className="settings-card-body">
              <div className="settings-grid-2col">
                <div className="form-group-pro">
                  <label>Devotional Tone / Persona</label>
                  <select
                    className="input-pro"
                    value={botConfig.tone}
                    onChange={(e) => setBotConfig({ ...botConfig, tone: e.target.value })}
                  >
                    <option value="bhakt">Devotional & Warm (Traditional respectful greeting)</option>
                    <option value="advisor">Professional Pilgrimage Consultant (Itinerary-focused)</option>
                    <option value="concise">Fast & Concise (Direct timings & pricing)</option>
                  </select>
                </div>
                <div className="form-group-pro">
                  <label>Real-Time Lead Extraction Engine</label>
                  <div className="feature-toggle-card">
                    <input
                      type="checkbox"
                      id="autoExtractCheck"
                      checked={botConfig.autoExtract}
                      onChange={(e) => setBotConfig({ ...botConfig, autoExtract: e.target.checked })}
                    />
                    <label htmlFor="autoExtractCheck" style={{ margin: 0, cursor: "pointer" }}>
                      <strong>Auto-Extract Leads</strong>
                      <small>Automatically captures Name, Phone, Destination & Travellers from chat.</small>
                    </label>
                  </div>
                </div>
              </div>

              <div className="form-group-pro" style={{ marginTop: "12px" }}>
                <label>Bot Initial Welcome Greeting</label>
                <textarea
                  rows={4}
                  value={botConfig.welcomeMsg}
                  onChange={(e) => setBotConfig({ ...botConfig, welcomeMsg: e.target.value })}
                  className="input-pro textarea-pro"
                  placeholder="Initial greeting message presented to devotees when opening the planner..."
                />
              </div>

              <div className="settings-card-footer">
                <button type="submit" className="btn-pro-primary">
                  Save AI Preferences
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ================= CARD 4: DATA MANAGEMENT & BACKUP ================= */}
        {(activeSection === "all" || activeSection === "backup") && (
          <div className="settings-card-pro">
            <div className="settings-card-pro-header">
              <div className="settings-card-pro-title">
                <span className="card-pro-icon">
                  <DatabaseIcon size={18} />
                </span>
                <div>
                  <h4>Data Management, Backup & Maintenance</h4>
                  <p>Download full JSON backup, restore previous data, or reset system defaults</p>
                </div>
              </div>
              <span className={`status-badge ${storageInfo.isCloud ? "badge-success" : "badge-neutral"}`}>
                <span className={`badge-dot ${storageInfo.isCloud ? "green" : "amber"}`} />
                {storageInfo.isCloud ? "Cloud DB Connected" : "Local Cache Active"}
              </span>
            </div>

            <div className="settings-card-body">
              <div className="db-status-banner" style={{ marginTop: 0, marginBottom: "18px" }}>
                <div className="db-status-left">
                  <div className="db-dot-live" />
                  <div>
                    <strong>Active Storage:</strong>{" "}
                    {storageInfo.isCloud
                      ? "Cloud Database Synchronized + Local Cache"
                      : "Standalone Browser Storage"}
                    <div style={{ fontSize: "0.75rem", color: "var(--crm-text-muted)" }}>
                      Live Leads in DB: <strong>{leads.length}</strong> · Active Pilgrimage Packages:{" "}
                      <strong>{packagesList.length}</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="backup-actions-grid">
                {/* 1. Download Backup */}
                <div className="backup-action-card">
                  <div className="backup-card-top">
                    <div className="backup-icon-wrap">
                      <DownloadIcon size={18} />
                    </div>
                    <div className="backup-info">
                      <h5>Download Full Backup</h5>
                      <p>Export all live devotee leads, tour packages, and settings to JSON.</p>
                    </div>
                  </div>
                  <button type="button" className="btn-pro-primary" onClick={handleDownloadBackup}>
                    <DownloadIcon size={14} />
                    <span>Download .JSON</span>
                  </button>
                </div>

                {/* 2. Restore Backup */}
                <div className="backup-action-card">
                  <div className="backup-card-top">
                    <div className="backup-icon-wrap">
                      <UploadIcon size={18} />
                    </div>
                    <div className="backup-info">
                      <h5>Restore from Backup</h5>
                      <p>Upload a JSON backup file to restore leads, packages, and settings to Cloud DB.</p>
                    </div>
                  </div>
                  <label className="btn-pro-outline btn-file-label">
                    <UploadIcon size={14} />
                    <span>Upload .JSON</span>
                    <input
                      type="file"
                      accept=".json"
                      onChange={handleImportBackup}
                      style={{ display: "none" }}
                    />
                  </label>
                </div>

                {/* 3. Clear All Leads */}
                <div className="backup-action-card">
                  <div className="backup-card-top">
                    <div className="backup-icon-wrap">
                      <RefreshIcon size={18} />
                    </div>
                    <div className="backup-info">
                      <h5>Clear All Leads</h5>
                      <p>Permanently remove all enquiry rows from your live Supabase leads table.</p>
                    </div>
                  </div>
                  <button type="button" className="btn-pro-outline" onClick={() => setConfirmAction("clearLeads")}>
                    <RefreshIcon size={14} />
                    <span>Wipe Leads Table</span>
                  </button>
                </div>

                {/* 4. Reset Packages */}
                <div className="backup-action-card">
                  <div className="backup-card-top">
                    <div className="backup-icon-wrap">
                      <PackageIcon size={18} />
                    </div>
                    <div className="backup-info">
                      <h5>Reset Pilgrimage Packages</h5>
                      <p>Restore the 6 core pilgrimage packages inside your Supabase catalog.</p>
                    </div>
                  </div>
                  <button type="button" className="btn-pro-outline" onClick={() => setConfirmAction("resetPackages")}>
                    <PackageIcon size={14} />
                    <span>Reset Packages</span>
                  </button>
                </div>
              </div>

              {/* Danger Zone */}
              <div className="danger-zone-box">
                <div className="danger-zone-left">
                  <span className="danger-icon-wrap">
                    <AlertIcon size={20} />
                  </span>
                  <div>
                    <strong>Danger Zone: Factory Reset Cloud CRM</strong>
                    <p>All live leads will be deleted, packages and agency settings reset to defaults, and PIN reset to 1234.</p>
                  </div>
                </div>
                <button type="button" className="btn-danger-solid" onClick={() => setConfirmAction("factoryReset")}>
                  Factory Reset CRM
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* STYLED IN-APP CONFIRMATION MODAL */}
      {confirmAction && (
        <div className="drawer-backdrop" onClick={() => setConfirmAction(null)}>
          <div className="crm-modal-box" style={{ maxWidth: "420px" }} onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <h3 style={{ color: confirmAction !== "resetPackages" ? "var(--crm-danger)" : "var(--crm-text)" }}>
                {confirmAction === "clearLeads" && "Wipe All Leads Confirmation"}
                {confirmAction === "resetPackages" && "Reset Tour Packages"}
                {confirmAction === "factoryReset" && "Confirm Factory Reset"}
              </h3>
              <button className="btn-icon-soft" onClick={() => setConfirmAction(null)}>✕</button>
            </div>
            <div className="crm-modal-body">
              <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--crm-text-secondary)", lineHeight: 1.55 }}>
                {confirmAction === "clearLeads" && "This will permanently delete every devotee lead from your live Supabase PostgreSQL database."}
                {confirmAction === "resetPackages" && "This will restore your Supabase pilgrimage packages catalog back to the 6 standard circuits."}
                {confirmAction === "factoryReset" && "Warning: This will permanently wipe all live Supabase leads, reset your packages & agency settings to defaults, and reset your admin PIN back to 1234."}
              </p>
            </div>
            <div className="crm-modal-footer">
              <button type="button" className="btn-secondary" onClick={() => setConfirmAction(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                style={confirmAction !== "resetPackages" ? { background: "var(--crm-danger)" } : undefined}
                onClick={executeConfirmedAction}
              >
                {confirmAction === "factoryReset" ? "Reset Everything" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
