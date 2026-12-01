import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import {
  fetchLeads,
  createLead,
  updateLead,
  deleteLead,
  getLeadStats,
  getStorageInfo,
  syncWhatsappBrainSettings,
} from "../services/databaseService";
import { fetchPackages, savePackage, deletePackage } from "../services/packageService";
import {
  ArrowRightIcon,
  CalendarIcon,
  ChatIcon,
  CheckCircleIcon,
  ClockIcon,
  DownloadIcon,
  EditIcon,
  FlameIcon,
  KanbanIcon,
  MapPinIcon,
  OverviewIcon,
  PackageIcon,
  PhoneIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  SettingsIcon,
  TrashIcon,
  UsersIcon,
  WhatsAppIcon,
} from "./Icons";
import SettingsTab from "./SettingsTab";
import WhatsAppAgentTab from "./WhatsAppAgentTab";
import "./CrmDashboard.css";
import "./ToursCatalog.css";

const DHAM_ICONS = {
  ayodhya: "ॐ",
  kedarnath: "🏔️",
  badrinath: "⛰️",
  vaishno: "🌸",
  chardham: "✨",
  tirupati: "🚩",
  kashi: "🔱",
  varanasi: "🔱",
  vrindavan: "🦚",
  mathura: "🦚",
};

function getDhamIcon(dest) {
  if (!dest) return "🛕";
  const low = dest.toLowerCase();
  for (const [k, v] of Object.entries(DHAM_ICONS)) {
    if (low.includes(k)) return v;
  }
  return "🛕";
}

function formatLeadRef(id) {
  if (!id) return "YT-001";
  const s = String(id);
  if (s.startsWith("seed-")) {
    return `YT-10${s.replace("seed-", "")}`;
  }
  return `YT-${s.slice(-4).toUpperCase()}`;
}

const STATUS_CONFIG = {
  new: { label: "New", pillClass: "new", dotColor: "#F59E0B" },
  contacted: { label: "Contacted", pillClass: "contacted", dotColor: "#3B82F6" },
  booked: { label: "Booked", pillClass: "booked", dotColor: "#10B981" },
  cancelled: { label: "Cancelled", pillClass: "cancelled", dotColor: "#EF4444" },
};

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return (
    d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) +
    " · " +
    d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true })
  );
}

function downloadLeadsCsv(leads) {
  if (!leads.length) return false;
  const headers = ["ID", "Name", "Phone", "Destination", "Travellers", "Date", "Status", "Notes", "Created At"];
  const rows = leads.map((l) => [
    `"${l.id}"`,
    `"${l.name || ""}"`,
    `"${l.phone || ""}"`,
    `"${l.destination || ""}"`,
    `"${l.travellers || ""}"`,
    `"${l.preferred_date || ""}"`,
    `"${l.status || ""}"`,
    `"${(l.notes || "").replace(/"/g, '""')}"`,
    `"${l.created_at || ""}"`,
  ]);

  const csv = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
  const link = document.createElement("a");
  link.href = encodeURI(csv);
  link.download = `yatra-saathi-leads-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}

export default function CrmDashboard({ onSwitchToChat }) {
  // Navigation ("overview" | "leads" | "pipeline" | "tours" | "settings")
  const [activeTab, setActiveTab] = useState("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const viewBodyRef = useRef(null);
  const dirtyNotesRef = useRef({});
  const noteTimersRef = useRef({});
  const noteLatestRef = useRef({});

  // Reset scroll position when switching tabs
  useEffect(() => {
    viewBodyRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  // Data
  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState({});
  const [packagesList, setPackagesList] = useState([]);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterDest, setFilterDest] = useState("all");
  const [loading, setLoading] = useState(true);
  const [whatsappConnected, setWhatsappConnected] = useState(false);

  // Inspector Drawer & Modals
  const [inspectingLead, setInspectingLead] = useState(null);
  const [showAddLeadModal, setShowAddLeadModal] = useState(false);
  const [showTourModal, setShowTourModal] = useState(false);
  const [showWaModal, setShowWaModal] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [confirmDeleteTourId, setConfirmDeleteTourId] = useState(null);

  // Toast Notifications
  const [toasts, setToasts] = useState([]);
  const showToast = (message) => {
    const id = Date.now() + Math.random();
    setToasts((curr) => [...curr, { id, message }]);
    setTimeout(() => {
      setToasts((curr) => curr.filter((t) => t.id !== id));
    }, 3000);
  };

  // Lead Form
  const [addLeadForm, setAddLeadForm] = useState({
    name: "",
    phone: "",
    destination: "Ayodhya",
    travellers: "2",
    preferred_date: "",
    status: "new",
    notes: "",
  });

  // Tour Package Form (Add / Edit)
  const [tourForm, setTourForm] = useState({
    id: "",
    name: "",
    hindi: "",
    days: "3 Days · 2 Nights",
    price: "₹7,999",
    from: "Delhi",
    icon: "ॐ",
    inclusions: "Hotel Stay, Pure Veg Meals, AC Cab, Darshan Pass Help",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    const [leadsData, packagesData] = await Promise.all([fetchLeads(), fetchPackages()]);
    const mergedLeads = leadsData.map((l) =>
      dirtyNotesRef.current[l.id] ? { ...l, notes: noteLatestRef.current[l.id] } : l
    );
    const statsData = await getLeadStats(mergedLeads);
    setLeads(mergedLeads);
    setStats(statsData);
    setPackagesList(packagesData);
    fetch("/api/whatsapp-config")
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && d?.config) setWhatsappConnected(Boolean(d.config.connected));
      })
      .catch(() => {});
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 20000);
    return () => clearInterval(interval);
  }, [loadData]);

  // Lead Actions
  const handleUpdateStatus = async (id, newStatus) => {
    await updateLead(id, { status: newStatus });
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, status: newStatus } : l)));
    if (inspectingLead?.id === id) {
      setInspectingLead((prev) => ({ ...prev, status: newStatus }));
    }
    showToast(`Status updated to ${STATUS_CONFIG[newStatus]?.label || newStatus}`);
    getLeadStats().then(setStats);
  };

  const flushNoteSave = async (id) => {
    if (noteTimersRef.current[id]) {
      clearTimeout(noteTimersRef.current[id]);
      delete noteTimersRef.current[id];
    }
    if (!dirtyNotesRef.current[id]) return;
    const latestText = noteLatestRef.current[id] ?? "";
    await updateLead(id, { notes: latestText });
    if (noteLatestRef.current[id] === latestText) {
      delete dirtyNotesRef.current[id];
    }
  };

  const handleUpdateNotes = (id, notes) => {
    dirtyNotesRef.current[id] = true;
    noteLatestRef.current[id] = notes;

    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, notes } : l)));
    setInspectingLead((prev) => (prev?.id === id ? { ...prev, notes } : prev));

    if (noteTimersRef.current[id]) {
      clearTimeout(noteTimersRef.current[id]);
    }
    noteTimersRef.current[id] = setTimeout(() => {
      flushNoteSave(id);
    }, 500);
  };

  const handleConfirmDeleteLead = async () => {
    if (!confirmDeleteId) return;
    await deleteLead(confirmDeleteId);
    if (inspectingLead?.id === confirmDeleteId) setInspectingLead(null);
    setConfirmDeleteId(null);
    showToast("Enquiry deleted successfully.");
    loadData();
  };

  const handleCreateLead = async (e) => {
    e.preventDefault();
    if (!addLeadForm.name.trim() || !addLeadForm.phone.trim()) {
      return showToast("Name and Phone are required.");
    }
    await createLead(addLeadForm);
    setShowAddLeadModal(false);
    setAddLeadForm({
      name: "",
      phone: "",
      destination: "Ayodhya",
      travellers: "2",
      preferred_date: "",
      status: "new",
      notes: "",
    });
    showToast("New enquiry saved successfully.");
    loadData();
  };

  // Tour Package Actions
  const handleSaveTourSubmit = async (e) => {
    e.preventDefault();
    if (!tourForm.name.trim() || !tourForm.price.trim()) {
      return showToast("Package Name and Price are required.");
    }

    const payload = {
      ...tourForm,
      inclusions: typeof tourForm.inclusions === "string"
        ? tourForm.inclusions.split(",").map((s) => s.trim()).filter(Boolean)
        : tourForm.inclusions,
    };

    const updated = await savePackage(payload);
    setPackagesList(updated);
    syncWhatsappBrainSettings({ packagesList: updated });
    setShowTourModal(false);
    setTourForm({
      id: "",
      name: "",
      hindi: "",
      days: "3 Days · 2 Nights",
      price: "₹7,999",
      from: "Delhi",
      icon: "ॐ",
      inclusions: "Hotel Stay, Pure Veg Meals, AC Cab, Darshan Pass Help",
    });
    showToast("Tour package saved successfully.");
  };

  const handleOpenEditTour = (tour) => {
    setTourForm({
      id: tour.id,
      name: tour.name,
      hindi: tour.hindi || "",
      days: tour.days || "",
      price: tour.price || "",
      from: tour.from || "",
      icon: tour.icon || "ॐ",
      inclusions: Array.isArray(tour.inclusions) ? tour.inclusions.join(", ") : (tour.inclusions || ""),
    });
    setShowTourModal(true);
  };

  const handleConfirmDeleteTour = async () => {
    if (!confirmDeleteTourId) return;
    const updated = await deletePackage(confirmDeleteTourId);
    setPackagesList(updated);
    syncWhatsappBrainSettings({ packagesList: updated });
    setConfirmDeleteTourId(null);
    showToast("Package deleted from catalog.");
  };

  // WhatsApp Sender
  const sendWhatsApp = (lead, template) => {
    const dest = lead.destination || "Temple Tour";
    let text = "";
    if (template === "welcome") {
      text = `Hello ${lead.name || ""},\nThank you for your enquiry regarding our *${dest}* tour package with Yatra Saathi.\nPlease let us know how we can help plan your travel dates and stay.`;
    } else if (template === "quote") {
      text = `Hello ${lead.name || ""},\nWe have comfortable packages ready for *${dest}*.\n• Included: Hotel Stay, Veg Meals, Cab Pickup & Darshan Assistance.\nCould you please share your preferred travel dates?`;
    } else if (template === "booked") {
      text = `Hello ${lead.name || ""},\nYour *${dest}* trip booking details are confirmed. Please review your trip details and contact us anytime if you need help.`;
    }

    const phone = lead.phone ? `91${lead.phone.replace(/\D/g, "").slice(-10)}` : "";
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, "_blank");
    setShowWaModal(null);
    if (lead.status === "new") {
      handleUpdateStatus(lead.id, "contacted");
    }
    showToast("Opening WhatsApp chat...");
  };

  // Unique Destinations
  const uniqueDestinations = useMemo(() => {
    const set = new Set();
    leads.forEach((l) => l.destination && set.add(l.destination.toLowerCase()));
    return Array.from(set);
  }, [leads]);

  // Filtered Leads
  const filteredLeads = useMemo(() => {
    return leads.filter((lead) => {
      if (filterStatus !== "all" && lead.status !== filterStatus) return false;
      if (filterDest !== "all" && (lead.destination || "").toLowerCase() !== filterDest.toLowerCase()) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          (lead.name || "").toLowerCase().includes(q) ||
          (lead.phone || "").includes(q) ||
          (lead.destination || "").toLowerCase().includes(q) ||
          (lead.notes || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [leads, filterStatus, filterDest, search]);

  return (
    <div className="crm-app-shell">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div className="crm-sidebar-backdrop" onClick={() => setMobileMenuOpen(false)} />
      )}

      {/* ================= LEFT SAAS SIDEBAR ================= */}
      <aside className={`crm-sidebar ${mobileMenuOpen ? "mobile-open" : ""}`}>
        <div className="crm-sidebar-brand">
          <div className="crm-brand-left">
            <div className="crm-brand-icon">ॐ</div>
            <div className="crm-brand-title">
              <strong>Yatra Saathi CRM</strong>
              <span>Travel Agency CRM</span>
            </div>
          </div>
          <button
            className="crm-sidebar-close-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close menu"
          >
            ✕
          </button>
        </div>

        <nav className="crm-nav-list">
          <button
            className={`crm-nav-item ${activeTab === "overview" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("overview");
              setMobileMenuOpen(false);
            }}
          >
            <div className="crm-nav-left">
              <OverviewIcon size={16} />
              <span>Dashboard</span>
            </div>
          </button>

          <button
            className={`crm-nav-item ${activeTab === "leads" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("leads");
              setMobileMenuOpen(false);
            }}
          >
            <div className="crm-nav-left">
              <UsersIcon size={16} />
              <span>All Enquiries</span>
            </div>
            <span className="crm-nav-badge">{leads.length}</span>
          </button>

          <button
            className={`crm-nav-item ${activeTab === "pipeline" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("pipeline");
              setMobileMenuOpen(false);
            }}
          >
            <div className="crm-nav-left">
              <KanbanIcon size={16} />
              <span>Booking Stages</span>
            </div>
            {stats.new > 0 && <span className="crm-nav-badge">{stats.new} new</span>}
          </button>

          <button
            className={`crm-nav-item ${activeTab === "whatsapp" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("whatsapp");
              setMobileMenuOpen(false);
            }}
          >
            <div className="crm-nav-left">
              <WhatsAppIcon size={16} />
              <span>WhatsApp Setup</span>
            </div>
            <span className={`crm-nav-badge ${whatsappConnected ? "live" : ""}`}>
              {whatsappConnected ? "LIVE" : "Connect"}
            </span>
          </button>

          <button
            className={`crm-nav-item ${activeTab === "tours" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("tours");
              setMobileMenuOpen(false);
            }}
          >
            <div className="crm-nav-left">
              <PackageIcon size={16} />
              <span>Tour Packages</span>
            </div>
            <span className="crm-nav-badge">{packagesList.length}</span>
          </button>

          <button
            className={`crm-nav-item ${activeTab === "settings" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("settings");
              setMobileMenuOpen(false);
            }}
          >
            <div className="crm-nav-left">
              <SettingsIcon size={16} />
              <span>Settings</span>
            </div>
          </button>
        </nav>

        <div className="crm-sidebar-footer">
          <div className="crm-admin-pill">
            <div className="crm-admin-avatar">AD</div>
            <div className="crm-admin-meta">
              <strong>Admin User</strong>
              <span>
                <i className="status-online-dot" /> Online
              </span>
            </div>
          </div>
          <button
            className="crm-logout-btn"
            onClick={() => {
              sessionStorage.removeItem("yatra_crm_auth");
              onSwitchToChat();
            }}
            title="Lock CRM & Return to Chat"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
          </button>
        </div>
      </aside>

      {/* ================= MAIN VIEWPORT ================= */}
      <div className="crm-main-viewport">
        {/* TOPBAR */}
        <header className="crm-topbar">
          <div className="crm-topbar-left">
            <button
              className="crm-hamburger-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open Navigation Menu"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <line x1="3" y1="12" x2="21" y2="12"></line>
                <line x1="3" y1="6" x2="21" y2="6"></line>
                <line x1="3" y1="18" x2="21" y2="18"></line>
              </svg>
            </button>
            <div className="crm-topbar-title">
              <h1>
                {activeTab === "overview" && "Dashboard"}
                {activeTab === "leads" && "All Enquiries"}
                {activeTab === "pipeline" && "Booking Stages"}
                {activeTab === "whatsapp" && "WhatsApp Setup"}
                {activeTab === "tours" && "Tour Packages"}
                {activeTab === "settings" && "Settings"}
              </h1>
            </div>
          </div>

          <div className="crm-topbar-actions">
            {activeTab === "tours" && (
              <button
                className="btn-primary btn-topbar-action"
                onClick={() => {
                  setTourForm({
                    id: "",
                    name: "",
                    hindi: "",
                    days: "3 Days · 2 Nights",
                    price: "₹7,999",
                    from: "Delhi",
                    icon: "ॐ",
                    inclusions: "Hotel Stay, Pure Veg Meals, AC Cab, Darshan Pass Help",
                  });
                  setShowTourModal(true);
                }}
              >
                <PlusIcon size={15} />
                <span className="btn-label-desktop">Add Package</span>
                <span className="btn-label-mobile">Add</span>
              </button>
            )}

            {(activeTab === "overview" || activeTab === "leads") && (
              <button
                className="btn-secondary btn-topbar-action btn-export-action"
                onClick={() => {
                  const ok = downloadLeadsCsv(leads);
                  if (ok) showToast("Enquiries CSV downloaded.");
                  else showToast("No enquiries available to download.");
                }}
                title="Download Excel CSV"
              >
                <DownloadIcon size={15} />
                <span className="btn-label-desktop">Download CSV</span>
              </button>
            )}

            {(activeTab === "overview" || activeTab === "leads" || activeTab === "pipeline") && (
              <button
                className="btn-primary btn-topbar-action"
                onClick={() => setShowAddLeadModal(true)}
              >
                <PlusIcon size={15} />
                <span className="btn-label-desktop">Add Enquiry</span>
                <span className="btn-label-mobile">Add</span>
              </button>
            )}

            <button
              className="btn-secondary btn-topbar-action btn-bot-action"
              onClick={onSwitchToChat}
              title="Open Travel Chat Page"
            >
              <ChatIcon size={15} />
              <span className="btn-label-desktop">Open Chat</span>
              <span className="btn-label-mobile">Chat</span>
            </button>
          </div>
        </header>

        {/* SCROLLABLE VIEW BODY */}
        <main className="crm-view-body" ref={viewBodyRef}>
          {/* TAB 1: INTERACTIVE EXECUTIVE OVERVIEW */}
          {activeTab === "overview" && (
            <div className="overview-container">
              {/* Top Cloud & Realtime Status Ribbon */}
              <div className="overview-sync-ribbon">
                <div className="sync-ribbon-left">
                  {getStorageInfo().isCloud ? (
                    <span className="sync-badge cloud" title="Live Supabase Database">
                      <span className="sync-dot live" />
                      <span>Database Connected</span>
                    </span>
                  ) : (
                    <span className="sync-badge local" title="Browser Storage">
                      <span className="sync-dot pulse" />
                      <span>Local Storage</span>
                    </span>
                  )}
                  <span className="sync-time-label">
                    Total Enquiries: <strong>{leads.length}</strong> · Active Packages: <strong>{packagesList.length}</strong>
                  </span>
                </div>
                <div className="sync-ribbon-right">
                  <button
                    className="btn-sync-refresh"
                    onClick={() => {
                      loadData();
                      showToast("Data refreshed.");
                    }}
                    title="Refresh data"
                  >
                    <RefreshIcon size={13} />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              {/* 5 Interactive Metrics Cards */}
              <div className="crm-metrics-grid">
                {/* 1. Total Enquiries */}
                <div
                  className="metric-card total interactive"
                  onClick={() => {
                    setFilterStatus("all");
                    setFilterDest("all");
                    setSearch("");
                    setActiveTab("leads");
                  }}
                >
                  <div className="metric-card-header">
                    <span className="metric-title">Total Enquiries</span>
                    <div className="metric-icon-wrap">
                      <UsersIcon size={15} />
                    </div>
                  </div>
                  <span className="metric-value">{stats.total || 0}</span>
                  <span className="metric-footer">All saved customer enquiries</span>
                  <div className="metric-card-action-hint">
                    <span>View Enquiries</span>
                    <ArrowRightIcon size={13} />
                  </div>
                </div>

                {/* 2. New Enquiries */}
                <div
                  className="metric-card new interactive"
                  onClick={() => {
                    setFilterStatus("new");
                    setFilterDest("all");
                    setActiveTab("leads");
                  }}
                >
                  <div className="metric-card-header">
                    <span className="metric-title">New Enquiries</span>
                    <div className="metric-icon-wrap">
                      <ClockIcon size={15} />
                    </div>
                  </div>
                  <span className="metric-value">{stats.new || 0}</span>
                  <span className="metric-footer">Waiting for first call</span>
                  <div className="metric-card-action-hint">
                    <span>Show New</span>
                    <ArrowRightIcon size={13} />
                  </div>
                </div>

                {/* 3. Contacted */}
                <div
                  className="metric-card contacted interactive"
                  onClick={() => {
                    setFilterStatus("contacted");
                    setFilterDest("all");
                    setActiveTab("leads");
                  }}
                >
                  <div className="metric-card-header">
                    <span className="metric-title">Contacted</span>
                    <div className="metric-icon-wrap">
                      <ChatIcon size={15} />
                    </div>
                  </div>
                  <span className="metric-value">{stats.contacted || 0}</span>
                  <span className="metric-footer">Details & rates shared</span>
                  <div className="metric-card-action-hint">
                    <span>Show Contacted</span>
                    <ArrowRightIcon size={13} />
                  </div>
                </div>

                {/* 4. Confirmed Bookings */}
                <div
                  className="metric-card booked interactive"
                  onClick={() => {
                    setFilterStatus("booked");
                    setFilterDest("all");
                    setActiveTab("leads");
                  }}
                >
                  <div className="metric-card-header">
                    <span className="metric-title">Confirmed Bookings</span>
                    <div className="metric-icon-wrap">
                      <CheckCircleIcon size={15} />
                    </div>
                  </div>
                  <span className="metric-value">{stats.booked || 0}</span>
                  <span className="metric-footer">Trip confirmed</span>
                  <div className="metric-card-action-hint">
                    <span>Show Confirmed</span>
                    <ArrowRightIcon size={13} />
                  </div>
                </div>

                {/* 5. Most Popular */}
                <div
                  className="metric-card top interactive"
                  onClick={() => {
                    if (stats.topDestination && stats.topDestination !== "—") {
                      setFilterDest(stats.topDestination.toLowerCase());
                      setFilterStatus("all");
                      setActiveTab("leads");
                    }
                  }}
                >
                  <div className="metric-card-header">
                    <span className="metric-title">Most Popular</span>
                    <div className="metric-icon-wrap">
                      <FlameIcon size={15} />
                    </div>
                  </div>
                  <span className="metric-value">{stats.topDestination || "—"}</span>
                  <span className="metric-footer">
                    {stats.topDestCount
                      ? `${stats.topDestCount} ${stats.topDestCount === 1 ? "enquiry" : "enquiries"}`
                      : "Waiting for enquiries"}
                  </span>
                  <div className="metric-card-action-hint">
                    <span>Filter Place</span>
                    <ArrowRightIcon size={13} />
                  </div>
                </div>
              </div>

              {/* Quick Actions Hub Grid (Fixed 4-col minmax(0, 1fr)) */}
              <div className="overview-quick-actions-grid">
                <div className="quick-action-card" onClick={() => setShowAddLeadModal(true)}>
                  <div className="quick-action-icon">
                    <PlusIcon size={18} />
                  </div>
                  <div className="quick-action-content">
                    <strong>Add New Enquiry</strong>
                    <span>Save customer name & phone</span>
                  </div>
                  <ArrowRightIcon size={15} className="quick-action-arrow" />
                </div>

                <div className="quick-action-card" onClick={() => setActiveTab("pipeline")}>
                  <div className="quick-action-icon">
                    <KanbanIcon size={18} />
                  </div>
                  <div className="quick-action-content">
                    <strong>Booking Stages</strong>
                    <span>See all bookings by stage</span>
                  </div>
                  <ArrowRightIcon size={15} className="quick-action-arrow" />
                </div>

                <div className="quick-action-card" onClick={() => setActiveTab("tours")}>
                  <div className="quick-action-icon">
                    <PackageIcon size={18} />
                  </div>
                  <div className="quick-action-content">
                    <strong>Tour Packages ({packagesList.length})</strong>
                    <span>Update prices & package info</span>
                  </div>
                  <ArrowRightIcon size={15} className="quick-action-arrow" />
                </div>

                <div
                  className="quick-action-card"
                  onClick={() => {
                    const ok = downloadLeadsCsv(leads);
                    if (ok) showToast("Enquiries CSV downloaded.");
                    else showToast("No enquiries available to download.");
                  }}
                >
                  <div className="quick-action-icon">
                    <DownloadIcon size={18} />
                  </div>
                  <div className="quick-action-content">
                    <strong>Download Excel (CSV)</strong>
                    <span>Export all enquiries to a file</span>
                  </div>
                  <ArrowRightIcon size={15} className="quick-action-arrow" />
                </div>
              </div>

              {/* Dual Column Analytics: Popular Places & Booking Progress */}
              <div className="overview-dual-grid">
                {/* Column 1: Popular Destinations */}
                <div className="overview-card-block">
                  <div className="overview-card-block-header">
                    <div>
                      <h4>Popular Destinations</h4>
                      <p>Click any destination to view matching enquiries</p>
                    </div>
                    <button
                      className="btn-link-action"
                      onClick={() => {
                        setFilterDest("all");
                        setActiveTab("leads");
                      }}
                    >
                      View All ({uniqueDestinations.length}) <ArrowRightIcon size={12} />
                    </button>
                  </div>

                  <div className="destinations-pills-list">
                    {uniqueDestinations.length === 0 ? (
                      <p style={{ color: "var(--crm-text-muted)", fontSize: "0.85rem" }}>
                        No destinations recorded yet.
                      </p>
                    ) : (
                      uniqueDestinations.map((d) => {
                        const count = leads.filter(
                          (l) => (l.destination || "").toLowerCase() === d.toLowerCase()
                        ).length;
                        const percent = Math.round((count / (leads.length || 1)) * 100);
                        return (
                          <div
                            key={d}
                            className="destination-interactive-pill"
                            onClick={() => {
                              setFilterDest(d);
                              setFilterStatus("all");
                              setActiveTab("leads");
                            }}
                          >
                            <div className="dest-pill-left">
                              <span className="dest-symbol">{getDhamIcon(d)}</span>
                              <strong className="dest-name">{d.toUpperCase()}</strong>
                            </div>
                            <div className="dest-pill-right">
                              <span className="dest-count-tag">
                                {count} {count === 1 ? "enquiry" : "enquiries"}
                              </span>
                              <span className="dest-pct">{percent}%</span>
                              <ArrowRightIcon size={12} className="dest-arrow" />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Column 2: Booking Progress */}
                <div className="overview-card-block">
                  <div className="overview-card-block-header">
                    <div>
                      <h4>Booking Progress</h4>
                      <p>Track enquiries from first message to booking</p>
                    </div>
                    <button className="btn-link-action" onClick={() => setActiveTab("pipeline")}>
                      View Stages <ArrowRightIcon size={12} />
                    </button>
                  </div>

                  <div className="funnel-stages-container">
                    {/* Stage 1 */}
                    <div
                      className="funnel-stage-item interactive"
                      onClick={() => {
                        setFilterStatus("all");
                        setActiveTab("leads");
                      }}
                    >
                      <div className="funnel-stage-header">
                        <span>1. Total Enquiries</span>
                        <strong>{stats.total || 0} (100%)</strong>
                      </div>
                      <div className="funnel-progress-track">
                        <div className="funnel-progress-fill stage-1" style={{ width: "100%" }} />
                      </div>
                    </div>

                    {/* Stage 2 */}
                    <div
                      className="funnel-stage-item interactive"
                      onClick={() => {
                        setFilterStatus("contacted");
                        setActiveTab("leads");
                      }}
                    >
                      <div className="funnel-stage-header">
                        <span>2. Contacted</span>
                        <strong>
                          {stats.contacted || 0} (
                          {stats.total ? Math.round((stats.contacted / stats.total) * 100) : 0}%)
                        </strong>
                      </div>
                      <div className="funnel-progress-track">
                        <div
                          className="funnel-progress-fill stage-2"
                          style={{
                            width: `${
                              stats.total ? Math.round((stats.contacted / stats.total) * 100) : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>

                    {/* Stage 3 */}
                    <div
                      className="funnel-stage-item interactive"
                      onClick={() => {
                        setFilterStatus("booked");
                        setActiveTab("leads");
                      }}
                    >
                      <div className="funnel-stage-header">
                        <span>3. Confirmed Bookings</span>
                        <strong>
                          {stats.booked || 0} (
                          {stats.total ? Math.round((stats.booked / stats.total) * 100) : 0}%)
                        </strong>
                      </div>
                      <div className="funnel-progress-track">
                        <div
                          className="funnel-progress-fill stage-3"
                          style={{
                            width: `${
                              stats.total ? Math.round((stats.booked / stats.total) * 100) : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* RECENT ENQUIRIES QUICK TABLE */}
              <div className="crm-table-card">
                <div className="crm-table-card-header">
                  <div>
                    <strong>Recent Enquiries</strong>
                    <p>Click any row to view details and change status</p>
                  </div>
                  <button
                    className="btn-secondary"
                    style={{ height: "32px", padding: "0 12px", fontSize: "0.78rem" }}
                    onClick={() => setActiveTab("leads")}
                  >
                    <span>View All Enquiries</span>
                    <ArrowRightIcon size={13} />
                  </button>
                </div>
                <table className="pro-table compact-table">
                  <thead>
                    <tr>
                      <th>Customer Name</th>
                      <th>Phone</th>
                      <th>Destination</th>
                      <th>People</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leads.slice(0, 6).map((l) => (
                      <tr
                        key={l.id}
                        className="clickable-row"
                        onClick={() => setInspectingLead(l)}
                      >
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <span style={{ fontSize: "15px" }}>{getDhamIcon(l.destination)}</span>
                            <strong>{l.name || "Customer"}</strong>
                          </div>
                        </td>
                        <td>
                          <span className="phone-tag">{l.phone || "—"}</span>
                        </td>
                        <td>
                          <span className="dest-pill">{l.destination || "Trip"}</span>
                        </td>
                        <td>{l.travellers || "—"}</td>
                        <td>
                          <span className={`status-pill static ${l.status || "new"}`}>
                            {STATUS_CONFIG[l.status || "new"]?.label}
                          </span>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <button className="btn-whatsapp" onClick={() => setShowWaModal(l)}>
                            <WhatsAppIcon size={13} />
                            <span>WhatsApp</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                    {leads.length === 0 && (
                      <tr>
                        <td colSpan="6" className="empty-table-cell">
                          No enquiries yet. Click "Add Enquiry" or test the public chat to add one.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: ALL LEADS TABLE */}
          {activeTab === "leads" && (
            <>
              {/* TOOLBAR */}
              <div className="crm-data-toolbar">
                <div className="toolbar-search-box">
                  <span className="toolbar-search-icon">
                    <SearchIcon size={15} />
                  </span>
                  <input
                    className="toolbar-search-input"
                    type="text"
                    placeholder="Search by name, phone, destination, notes..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>

                <div className="toolbar-filters">
                  <select
                    className="toolbar-select"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                  >
                    <option value="all">All Statuses ({leads.length})</option>
                    <option value="new">New ({stats.new || 0})</option>
                    <option value="contacted">Contacted ({stats.contacted || 0})</option>
                    <option value="booked">Booked ({stats.booked || 0})</option>
                    <option value="cancelled">Cancelled ({stats.cancelled || 0})</option>
                  </select>

                  <select
                    className="toolbar-select"
                    value={filterDest}
                    onChange={(e) => setFilterDest(e.target.value)}
                  >
                    <option value="all">All Destinations</option>
                    {uniqueDestinations.map((d) => (
                      <option key={d} value={d}>{d.toUpperCase()}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* DATA TABLE */}
              <div className="crm-table-card">
                <table className="pro-table leads-table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Phone</th>
                      <th>Destination</th>
                      <th>People & Date</th>
                      <th>Status</th>
                      <th>Notes</th>
                      <th>Date Added</th>
                      <th style={{ textAlign: "right" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLeads.map((lead) => (
                      <tr key={lead.id}>
                        <td>
                          <div className="lead-cell-name" onClick={() => setInspectingLead(lead)}>
                            <strong>{lead.name || "Customer"}</strong>
                            <span className="lead-cell-sub">{formatLeadRef(lead.id)}</span>
                          </div>
                        </td>
                        <td>
                          <span className="phone-tag">{lead.phone || "—"}</span>
                        </td>
                        <td>
                          <span className="dest-pill">{lead.destination || "Yatra"}</span>
                        </td>
                        <td>
                          <div style={{ fontSize: "0.82rem", whiteSpace: "nowrap" }}>
                            <strong>
                              {lead.travellers
                                ? /\bpax\b/i.test(lead.travellers)
                                  ? lead.travellers
                                  : `${lead.travellers} pax`
                                : "—"}
                            </strong>
                            <div style={{ color: "var(--crm-text-muted)", fontSize: "0.74rem" }}>
                              {lead.preferred_date || "Open dates"}
                            </div>
                          </div>
                        </td>
                        <td>
                          <select
                            className={`status-pill ${lead.status || "new"}`}
                            value={lead.status || "new"}
                            onChange={(e) => handleUpdateStatus(lead.id, e.target.value)}
                          >
                            <option value="new">New</option>
                            <option value="contacted">Contacted</option>
                            <option value="booked">Booked</option>
                            <option value="cancelled">Cancelled</option>
                          </select>
                        </td>
                        <td>
                          <input
                            type="text"
                            className="notes-input"
                            value={lead.notes || ""}
                            title={lead.notes || ""}
                            placeholder="Add note..."
                            onChange={(e) => handleUpdateNotes(lead.id, e.target.value)}
                            onBlur={() => flushNoteSave(lead.id)}
                          />
                        </td>
                        <td style={{ fontSize: "0.75rem", color: "var(--crm-text-muted)", whiteSpace: "nowrap" }}>
                          {formatDate(lead.created_at)}
                        </td>
                        <td>
                          <div className="table-actions">
                            {lead.phone && (
                              <button
                                className="btn-whatsapp compact"
                                onClick={() => setShowWaModal(lead)}
                                title="Send WhatsApp Message"
                              >
                                <WhatsAppIcon size={13} />
                                <span>WA</span>
                              </button>
                            )}
                            <button
                              className="btn-icon-soft"
                              onClick={() => setInspectingLead(lead)}
                              title="Inspect Full Details"
                            >
                              <SearchIcon size={14} />
                            </button>
                            <button
                              className="btn-icon-soft danger"
                              onClick={() => setConfirmDeleteId(lead.id)}
                              title="Delete Lead"
                            >
                              <TrashIcon size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredLeads.length === 0 && (
                      <tr>
                        <td colSpan="8" className="empty-table-cell">
                          No enquiries found. Click "Add Enquiry" to add a new customer.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* TAB 3: PIPELINE KANBAN */}
          {activeTab === "pipeline" && (
            <div className="crm-kanban">
              {Object.entries(STATUS_CONFIG).map(([key, config]) => {
                const colLeads = leads.filter((l) => (l.status || "new") === key);
                return (
                  <div key={key} className="kanban-col">
                    <div className={`kanban-col-header ${key}`}>
                      <span>{config.label}</span>
                      <span className="kanban-badge">{colLeads.length}</span>
                    </div>

                    <div className="kanban-cards-list">
                      {colLeads.length === 0 ? (
                        <div className="kanban-empty-state">
                          No {config.label.toLowerCase()} enquiries
                        </div>
                      ) : (
                        colLeads.map((lead) => (
                          <div key={lead.id} className="kanban-card" onClick={() => setInspectingLead(lead)}>
                            <div className="kanban-card-top">
                              <strong>{lead.name || "Unnamed"}</strong>
                              <span className="dest-pill">{lead.destination || "Yatra"}</span>
                            </div>
                            <div className="kanban-card-phone">
                              <PhoneIcon size={12} />
                              <span>{lead.phone || "No phone"}</span>
                            </div>
                            <div className="kanban-card-details">
                              <span>
                                <UsersIcon size={12} />{" "}
                                {lead.travellers
                                  ? /\bpax\b/i.test(lead.travellers)
                                    ? lead.travellers
                                    : `${lead.travellers} pax`
                                  : "—"}
                              </span>
                              <span>·</span>
                              <span>
                                <CalendarIcon size={12} /> {lead.preferred_date || "Open dates"}
                              </span>
                            </div>
                            {lead.notes && (
                              <div className="kanban-card-note">"{lead.notes}"</div>
                            )}
                            <div className="kanban-card-actions" onClick={(e) => e.stopPropagation()}>
                              <button
                                className="btn-whatsapp compact"
                                onClick={() => setShowWaModal(lead)}
                              >
                                <WhatsAppIcon size={12} />
                                <span>WA</span>
                              </button>
                              <select
                                className={`status-pill ${lead.status || "new"}`}
                                style={{ height: "26px", fontSize: "0.73rem", padding: "0 8px" }}
                                value={lead.status || "new"}
                                onChange={(e) => handleUpdateStatus(lead.id, e.target.value)}
                              >
                                <option value="new">New</option>
                                <option value="contacted">Contacted</option>
                                <option value="booked">Booked</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 4: REDESIGNED YATRA PACKAGES CATALOG */}
          {activeTab === "tours" && (
            <div className="tours-catalog-wrapper">
              <div className="tours-catalog-toolbar">
                <div className="tours-toolbar-left">
                  <span className="tours-count-badge">{packagesList.length} Active Packages</span>
                  <span className="tours-sync-subtext">
                    Changes made here appear immediately on Chat and WhatsApp
                  </span>
                </div>
                <span className="tour-status-tag">
                  <i /> Live Sync
                </span>
              </div>

              <div className="tours-grid">
                {packagesList.map((tour) => (
                  <div key={tour.id} className="tour-card-rich">
                    <div className="tour-card-topbar">
                      <div className="tour-icon-box">{tour.icon || "ॐ"}</div>
                      <div className="tour-top-actions">
                        <span className="tour-status-tag">
                          <i /> Active
                        </span>
                        <button
                          className="btn-card-edit"
                          onClick={() => handleOpenEditTour(tour)}
                          title="Edit Package"
                        >
                          <EditIcon size={13} />
                          <span>Edit</span>
                        </button>
                        <button
                          className="btn-card-delete"
                          onClick={() => setConfirmDeleteTourId(tour.id)}
                          title="Delete Package"
                        >
                          <TrashIcon size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="tour-card-info">
                      <h4>{tour.name}</h4>
                      {tour.hindi && <span className="tour-card-hindi">{tour.hindi}</span>}
                    </div>

                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <span className="inclusion-pill meta">
                        <ClockIcon size={12} /> {tour.days}
                      </span>
                      {tour.from && (
                        <span className="inclusion-pill meta">
                          <MapPinIcon size={12} /> {tour.from}
                        </span>
                      )}
                    </div>

                    <div className="tour-inclusions-list">
                      {Array.isArray(tour.inclusions) &&
                        tour.inclusions.map((item, idx) => (
                          <span key={idx} className="inclusion-pill">
                            ✓ {item}
                          </span>
                        ))}
                    </div>

                    <div className="tour-card-footer">
                      <div className="tour-price-block">
                        <span className="tour-price-label">Starting Price</span>
                        <div className="tour-price-val">
                          {tour.price} <small>/ person</small>
                        </div>
                      </div>
                      <button
                        className="btn-secondary"
                        style={{ height: "34px", padding: "0 12px", fontSize: "0.78rem" }}
                        onClick={() => handleOpenEditTour(tour)}
                      >
                        Modify Rates
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4B: WHATSAPP AI AGENT PLUGIN & INBOX */}
          {activeTab === "whatsapp" && (
            <WhatsAppAgentTab
              packagesList={packagesList}
              onReloadLeads={loadData}
              showToast={showToast}
            />
          )}

          {/* TAB 5: REDESIGNED ENTERPRISE SETTINGS */}
          {activeTab === "settings" && (
            <SettingsTab
              leads={leads}
              packagesList={packagesList}
              onReloadData={loadData}
              showToast={showToast}
              onLockDashboard={() => {
                sessionStorage.removeItem("yatra_crm_auth");
                if (onSwitchToChat) onSwitchToChat();
              }}
            />
          )}
        </main>

        {/* MOBILE BOTTOM NAVIGATION BAR */}
        <nav className="crm-mobile-bottom-bar">
          <button
            className={`mobile-bar-item ${activeTab === "overview" ? "active" : ""}`}
            onClick={() => setActiveTab("overview")}
          >
            <OverviewIcon size={18} />
            <span className="mobile-bar-label">Home</span>
          </button>
          <button
            className={`mobile-bar-item ${activeTab === "leads" ? "active" : ""}`}
            onClick={() => setActiveTab("leads")}
          >
            <UsersIcon size={18} />
            <span className="mobile-bar-label">Enquiries</span>
            {leads.length > 0 && <span className="mobile-bar-badge">{leads.length}</span>}
          </button>
          <button
            className={`mobile-bar-item ${activeTab === "pipeline" ? "active" : ""}`}
            onClick={() => setActiveTab("pipeline")}
          >
            <KanbanIcon size={18} />
            <span className="mobile-bar-label">Stages</span>
            {stats.new > 0 && <span className="mobile-bar-badge dot" />}
          </button>
          <button
            className={`mobile-bar-item ${activeTab === "whatsapp" ? "active" : ""}`}
            onClick={() => setActiveTab("whatsapp")}
          >
            <WhatsAppIcon size={18} />
            <span className="mobile-bar-label">WhatsApp</span>
            {whatsappConnected && <span className="mobile-bar-badge dot" style={{ background: "#16a34a" }} />}
          </button>
          <button
            className={`mobile-bar-item ${activeTab === "tours" ? "active" : ""}`}
            onClick={() => setActiveTab("tours")}
          >
            <PackageIcon size={18} />
            <span className="mobile-bar-label">Packages</span>
          </button>
          <button
            className={`mobile-bar-item ${activeTab === "settings" ? "active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            <SettingsIcon size={18} />
            <span className="mobile-bar-label">Settings</span>
          </button>
        </nav>
      </div>

      {/* ================= MODAL: ADD/EDIT TOUR PACKAGE ================= */}
      {showTourModal && (
        <div className="drawer-backdrop" onClick={() => setShowTourModal(false)}>
          <div className="crm-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <h3>{tourForm.id ? "Edit Tour Package" : "Add New Tour Package"}</h3>
              <button className="btn-icon-soft" onClick={() => setShowTourModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSaveTourSubmit}>
              <div className="crm-modal-body">
                <div className="crm-form-group">
                  <label>Package Name *</label>
                  <input
                    className="crm-form-input"
                    type="text"
                    required
                    placeholder="e.g. Ayodhya Ram Mandir"
                    value={tourForm.name}
                    onChange={(e) => setTourForm({ ...tourForm, name: e.target.value })}
                  />
                </div>
                <div className="crm-form-group">
                  <label>Short Description</label>
                  <input
                    className="crm-form-input"
                    type="text"
                    placeholder="e.g. Ram Temple Visit & Saryu Evening Aarti"
                    value={tourForm.hindi}
                    onChange={(e) => setTourForm({ ...tourForm, hindi: e.target.value })}
                  />
                </div>
                <div className="crm-form-row-2col">
                  <div className="crm-form-group">
                    <label>Duration *</label>
                    <input
                      className="crm-form-input"
                      type="text"
                      required
                      placeholder="e.g. 3 Days · 2 Nights"
                      value={tourForm.days}
                      onChange={(e) => setTourForm({ ...tourForm, days: e.target.value })}
                    />
                  </div>
                  <div className="crm-form-group">
                    <label>Starting Price *</label>
                    <input
                      className="crm-form-input"
                      type="text"
                      required
                      placeholder="e.g. ₹5,999"
                      value={tourForm.price}
                      onChange={(e) => setTourForm({ ...tourForm, price: e.target.value })}
                    />
                  </div>
                </div>
                <div className="crm-form-row-split">
                  <div className="crm-form-group">
                    <label>Departure Point</label>
                    <input
                      className="crm-form-input"
                      type="text"
                      placeholder="e.g. Ex Delhi / Lucknow"
                      value={tourForm.from}
                      onChange={(e) => setTourForm({ ...tourForm, from: e.target.value })}
                    />
                  </div>
                  <div className="crm-form-group">
                    <label>Icon Emblem</label>
                    <input
                      className="crm-form-input"
                      type="text"
                      placeholder="ॐ / 🏔️ / 🌸 / ✨"
                      value={tourForm.icon}
                      onChange={(e) => setTourForm({ ...tourForm, icon: e.target.value })}
                    />
                  </div>
                </div>
                <div className="crm-form-group">
                  <label>Inclusions (comma separated)</label>
                  <textarea
                    className="crm-form-textarea"
                    rows="2"
                    placeholder="Hotel Stay, Satvik Meals, AC Cab, VIP Darshan Assist..."
                    value={tourForm.inclusions}
                    onChange={(e) => setTourForm({ ...tourForm, inclusions: e.target.value })}
                  />
                </div>
              </div>
              <div className="crm-modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setShowTourModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save Package
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: DELETE TOUR CONFIRMATION ================= */}
      {confirmDeleteTourId && (
        <div className="drawer-backdrop" onClick={() => setConfirmDeleteTourId(null)}>
          <div className="crm-modal-box" style={{ maxWidth: "400px" }} onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <h3 style={{ color: "var(--crm-danger)" }}>Delete Package Confirmation</h3>
              <button className="btn-icon-soft" onClick={() => setConfirmDeleteTourId(null)}>✕</button>
            </div>
            <div className="crm-modal-body">
              <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--crm-text-secondary)", lineHeight: 1.55 }}>
                Are you sure you want to delete this tour package? This cannot be undone.
              </p>
            </div>
            <div className="crm-modal-footer">
              <button className="btn-secondary" onClick={() => setConfirmDeleteTourId(null)}>Cancel</button>
              <button
                className="btn-primary"
                style={{ background: "var(--crm-danger)" }}
                onClick={handleConfirmDeleteTour}
              >
                Delete Package
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= SLIDE-OVER RIGHT DRAWER (INSPECTOR) ================= */}
      {inspectingLead && (
        <div className="drawer-backdrop" onClick={() => setInspectingLead(null)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div className="drawer-title">
                <strong>{inspectingLead.name || "Customer"}</strong>
                <span>ID: {formatLeadRef(inspectingLead.id)}</span>
              </div>
              <button className="btn-icon-soft" onClick={() => setInspectingLead(null)}>✕</button>
            </div>

            <div className="drawer-body">
              <div className="drawer-section">
                <span className="drawer-section-title">Contact & Trip Details</span>
                <div className="drawer-info-grid">
                  <div className="drawer-info-item">
                    <label>WhatsApp / Phone</label>
                    <strong>{inspectingLead.phone || "—"}</strong>
                  </div>
                  <div className="drawer-info-item">
                    <label>Destination</label>
                    <strong style={{ textTransform: "capitalize" }}>{inspectingLead.destination || "—"}</strong>
                  </div>
                  <div className="drawer-info-item">
                    <label>People</label>
                    <strong>{inspectingLead.travellers || "—"}</strong>
                  </div>
                  <div className="drawer-info-item">
                    <label>Travel Dates</label>
                    <strong>{inspectingLead.preferred_date || "Open"}</strong>
                  </div>
                </div>
              </div>

              <div className="drawer-section">
                <span className="drawer-section-title">Booking Stage</span>
                <select
                  className={`status-pill ${inspectingLead.status || "new"}`}
                  style={{ width: "fit-content", height: "34px", fontSize: "0.86rem", padding: "0 14px" }}
                  value={inspectingLead.status || "new"}
                  onChange={(e) => handleUpdateStatus(inspectingLead.id, e.target.value)}
                >
                  <option value="new">New</option>
                  <option value="contacted">Contacted</option>
                  <option value="booked">Booked</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div className="drawer-section">
                <span className="drawer-section-title">Notes</span>
                <textarea
                  rows="4"
                  className="crm-form-textarea"
                  placeholder="Add customer requests, room needs, or call notes..."
                  value={inspectingLead.notes || ""}
                  onChange={(e) => handleUpdateNotes(inspectingLead.id, e.target.value)}
                  onBlur={() => flushNoteSave(inspectingLead.id)}
                />
              </div>

              <div className="drawer-section">
                <span className="drawer-section-title">Date Added</span>
                <div style={{ fontSize: "0.82rem", color: "var(--crm-text-muted)" }}>
                  Added On: {formatDate(inspectingLead.created_at)}
                </div>
              </div>
            </div>

            <div className="drawer-footer">
              <button
                className="btn-danger-outline"
                onClick={() => {
                  setConfirmDeleteId(inspectingLead.id);
                }}
              >
                <TrashIcon size={14} />
                <span>Delete Enquiry</span>
              </button>
              {inspectingLead.phone && (
                <button
                  className="btn-whatsapp"
                  style={{ height: "36px", padding: "0 14px", fontSize: "0.82rem" }}
                  onClick={() => setShowWaModal(inspectingLead)}
                >
                  <WhatsAppIcon size={15} />
                  <span>Send WhatsApp</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: MANUAL LEAD CREATION ================= */}
      {showAddLeadModal && (
        <div className="drawer-backdrop" onClick={() => setShowAddLeadModal(false)}>
          <div className="crm-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <h3>Add New Enquiry</h3>
              <button className="btn-icon-soft" onClick={() => setShowAddLeadModal(false)}>✕</button>
            </div>
            <form onSubmit={handleCreateLead}>
              <div className="crm-modal-body">
                <div className="crm-form-group">
                  <label>Customer Name *</label>
                  <input
                    className="crm-form-input"
                    type="text"
                    required
                    placeholder="e.g. Rajesh Verma"
                    value={addLeadForm.name}
                    onChange={(e) => setAddLeadForm({ ...addLeadForm, name: e.target.value })}
                  />
                </div>
                <div className="crm-form-group">
                  <label>Phone / WhatsApp *</label>
                  <input
                    className="crm-form-input"
                    type="tel"
                    required
                    placeholder="e.g. 9876543210"
                    value={addLeadForm.phone}
                    onChange={(e) => setAddLeadForm({ ...addLeadForm, phone: e.target.value })}
                  />
                </div>
                <div className="crm-form-group">
                  <label>Destination</label>
                  <select
                    className="crm-form-select"
                    value={addLeadForm.destination}
                    onChange={(e) => setAddLeadForm({ ...addLeadForm, destination: e.target.value })}
                  >
                    {packagesList.map((p) => (
                      <option key={p.id} value={p.name}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div className="crm-form-row-2col">
                  <div className="crm-form-group">
                    <label>Number of People</label>
                    <input
                      className="crm-form-input"
                      type="number"
                      min="1"
                      placeholder="e.g. 4"
                      value={addLeadForm.travellers}
                      onChange={(e) => setAddLeadForm({ ...addLeadForm, travellers: e.target.value })}
                    />
                  </div>
                  <div className="crm-form-group">
                    <label>Travel Date</label>
                    <input
                      className="crm-form-input"
                      type="text"
                      placeholder="e.g. 15 May or June"
                      value={addLeadForm.preferred_date}
                      onChange={(e) => setAddLeadForm({ ...addLeadForm, preferred_date: e.target.value })}
                    />
                  </div>
                </div>
                <div className="crm-form-group">
                  <label>Notes</label>
                  <textarea
                    className="crm-form-textarea"
                    rows="2"
                    placeholder="Special needs (senior care, budget, room preference)..."
                    value={addLeadForm.notes}
                    onChange={(e) => setAddLeadForm({ ...addLeadForm, notes: e.target.value })}
                  />
                </div>
              </div>
              <div className="crm-modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setShowAddLeadModal(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Save Enquiry</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: WHATSAPP TEMPLATE SENDER ================= */}
      {showWaModal && (
        <div className="drawer-backdrop" onClick={() => setShowWaModal(null)}>
          <div className="crm-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <h3>Quick WhatsApp Messages</h3>
              <button className="btn-icon-soft" onClick={() => setShowWaModal(null)}>✕</button>
            </div>
            <div className="crm-modal-body">
              <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--crm-text-secondary)" }}>
                Choose a quick message to send to <strong>{showWaModal.name}</strong> ({showWaModal.phone}):
              </p>

              <div className="wa-templates-grid">
                <div className="wa-template-card" onClick={() => sendWhatsApp(showWaModal, "welcome")}>
                  <strong>1. Welcome Message</strong>
                  <p>"Hello {showWaModal.name}, Thank you for your enquiry regarding {showWaModal.destination}..."</p>
                </div>

                <div className="wa-template-card" onClick={() => sendWhatsApp(showWaModal, "quote")}>
                  <strong>2. Package & Price Details</strong>
                  <p>"Hello {showWaModal.name}, We have comfortable packages ready for {showWaModal.destination}..."</p>
                </div>

                <div className="wa-template-card" onClick={() => sendWhatsApp(showWaModal, "booked")}>
                  <strong>3. Booking Confirmation</strong>
                  <p>"Hello {showWaModal.name}, Your {showWaModal.destination} trip booking details are confirmed..."</p>
                </div>
              </div>
            </div>
            <div className="crm-modal-footer">
              <button className="btn-secondary" onClick={() => setShowWaModal(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ================= CONFIRM DELETE LEAD MODAL ================= */}
      {confirmDeleteId && (
        <div className="drawer-backdrop" onClick={() => setConfirmDeleteId(null)}>
          <div className="crm-modal-box" style={{ maxWidth: "400px" }} onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <h3 style={{ color: "var(--crm-danger)" }}>Delete Enquiry</h3>
              <button className="btn-icon-soft" onClick={() => setConfirmDeleteId(null)}>✕</button>
            </div>
            <div className="crm-modal-body">
              <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--crm-text-secondary)", lineHeight: 1.55 }}>
                Are you sure you want to delete this customer enquiry? This cannot be undone.
              </p>
            </div>
            <div className="crm-modal-footer">
              <button className="btn-secondary" onClick={() => setConfirmDeleteId(null)}>Cancel</button>
              <button
                className="btn-primary"
                style={{ background: "var(--crm-danger)" }}
                onClick={handleConfirmDeleteLead}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= TOAST NOTIFICATIONS ================= */}
      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className="toast-item">
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
