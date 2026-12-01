# Yatra Saathi — Project Guide & Context for AI Agents

> Read this file before making any changes. It gives any AI coding agent or external model complete context about the architecture, UI conventions, environment setup, and current project state.

## 1. Product Overview

**Yatra Saathi** (`bhakti-yatra-chatbot`) is an AI-powered devotional pilgrimage guide chatbot paired with a full-featured, responsive Admin CRM Dashboard.

It has two cleanly separated routes (`src/App.jsx`):
1. **Public Devotional Chatbot (`/`)**: Pure visitor-facing chat UI (`src/components/Chatbot.jsx`) powered by Google Gemini AI. No admin/CRM buttons are exposed on the public interface.
2. **Admin CRM Dashboard (`/admin` or `#admin`)**: PIN-protected organiser suite (`src/components/PinLock.jsx`, default PIN `1234`, persisted in `localStorage` key `yatra_admin_pin` and session-unlocked via `sessionStorage` key `yatra_crm_auth`).

---

## 2. Current Architecture & Key Files

### Frontend Components (`src/components/`)
- **`Chatbot.jsx` / `Chatbot.css`**:
  - Full-view conversational guide with devotional persona, quick-reply chips, and interactive tour package cards synced from `packageService.js`.
  - Runs automatic background lead extraction (`tryCaptureLead`) on user messages.
- **`PinLock.jsx` / `PinLock.css`**:
  - 4-digit numeric PIN lock screen protecting `/admin`.
- **`Icons.jsx`**:
  - Unified zero-dependency inline vector SVG icon library used across Chatbot, PinLock, CRM Dashboard, and Settings.
- **`CrmDashboard.jsx` / `CrmDashboard.css` / `ToursCatalog.css`**:
  - **All CRM UI text, labels, tables, modals, and toasts are strictly in professional English.**
  - **5 Tabs**:
    1. `overview`: Interactive metric cards, Supabase/Local sync status ribbon, quick actions grid, destination demand breakdown, conversion funnel, and clickable recent enquiries table.
    2. `leads`: Searchable, filterable (by status & destination) leads table with inline status selector, inline notes, 1-click WhatsApp template modal, slide-over inspector drawer, and CSV export.
    3. `pipeline`: 4-column Kanban board (`new`, `contacted`, `booked`, `cancelled`), horizontally swipeable on tablets/phones.
    4. `tours`: Pilgrimage packages catalog CRUD (`fetchPackages`, `savePackage`, `deletePackage`), synced live with the public chatbot.
    5. `settings`: Renders `SettingsTab`.
  - **Mobile Navigation**: Slide-in sidebar drawer (`<= 960px`) + fixed 1-thumb bottom navigation bar (`<= 640px`).
- **`SettingsTab.jsx` / `SettingsTab.css`**:
  - Admin PIN change, Agency Profile, AI Persona & welcome message settings (`yatra_bot_settings`), read-only storage health indicator, and JSON backup import/export & factory reset. Supabase is wired cleanly via deployment environment variables (no manual DB credential UI in CRM).

### Services (`src/services/`) & Backend (`api/`)
- **`api/planner.js` (Vercel Serverless Function + Vite Dev Proxy in `vite.config.js`)**:
  - Proxies `POST /api/planner` to Google Gemini REST API (`gemini-2.5-flash` -> `gemini-4-hydrogen` cascade) using server-side `process.env.GEMINI_API_KEY`. Zero API keys exist in client code.
- **`aiService.js`**:
  - Autonomous AI Trip Planner prompt injecting live current date, Himalayan Kapat seasonal status, live packages, agency info, and multi-turn `tripContext`.
  - Requests structured JSON (`reply`, `tripPlan` with 3-tier budget & day-by-day steps, `nextChips`, and continuous `capturedLead`).
- **`leadExtractor.js`**:
  - Key-free offline regex fallback helper for phone/name capture.
- **`databaseService.js`**:
  - Dual-sync storage layer: Supabase PostgreSQL (`@supabase/supabase-js`) when configured, with automatic `localStorage` fallback/cache (`yatra_crm_leads`).
  - Provides `testSupabaseConnection` and `syncLocalLeadsToSupabase`.
- **`packageService.js`**:
  - Manages pilgrimage tour packages in `localStorage`.

---

## 3. UI & Code Conventions (Must Maintain)

- **Typography**: Consistent `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` across `styles.css`, `Chatbot.css`, `CrmDashboard.css`, and `PinLock.css`.
- **Theme Colors**: Primary saffron-orange `#E8590C` (`--crm-primary`), danger `#DC2626` (`--crm-danger`), warm neutral backgrounds (`#F8F9FA`, `#FAF8F6`, `#FFFFFF`).
- **Modals & Drawers**: `.drawer-backdrop` slides panels from the right, while `.drawer-backdrop:has(.crm-modal-box)` centers modal dialogs.
- **Responsive Forms**: Use `.crm-form-row-2col` and `.crm-form-row-split` instead of inline grid styles so modals stack cleanly on mobile (`<= 640px`).
- **Toast Placement**: Positioned at `bottom: 74px` on mobile (`<= 640px`) so it does not overlap `.crm-mobile-bottom-bar`.

---

## 4. Environment, Build & Deployment

- **OS**: Windows (PowerShell). Note that `npm.ps1` may be blocked by PowerShell execution policy, so always run npm via `cmd /c`.
- **Node Runtime**: Portable Node v26.13.1 is bundled at `.\.node\node-v26.13.1-win-x64` (also added to User `PATH`).
- **Dev Server**:
  ```powershell
  $env:PATH = "C:\Users\kashi's PC\Desktop\project\.node\node-v26.13.1-win-x64;" + $env:PATH
  cmd /c "npm run dev -- --port 5173"
  ```
- **Production Build**:
  ```powershell
  $env:PATH = "C:\Users\kashi's PC\Desktop\project\.node\node-v26.13.1-win-x64;" + $env:PATH
  cmd /c "npm run build"
  ```
- **Deployment**: `vercel.json` is configured with Vite SPA rewrites (`/(.*) -> /index.html`) so `/admin` routes never 404 on Vercel.
- **Git Branch**: `main` (local working tree clean; remote `origin` disconnected so user can attach their new GitHub account).
