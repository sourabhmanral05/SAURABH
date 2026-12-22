# FIFO Billing Tracker — Full Project Guide

> Complete, end-to-end documentation of the project as built till today. Nothing invented — every fact below is read directly from the codebase (`app.py`, `engine.py`, `config.json`, templates, docs).

---

## 1. What this project is

**Daily Schedule / FIFO Billing Tracker** is a local-first web app for one business process:

> **Master schedule (items dispatched by a company)** vs the **ERP billing invoices** received for those items — reconcile them with **FIFO allocation** so the team can see exactly what has been billed, what is pending, and what is overbilled.

It is designed for:
- **Accuracy first** — strict matching between invoice lines and schedule rows.
- **Local & private** — SQLite database on the same PC; no cloud, no external services.
- **Operational** — auto-import, background scheduler, Excel export, on-screen alerts, and a clean ERP-style UI.
- **Single-company deployment** — one PC, one login, one DB.

### Tech stack
- **Backend:** Python 3.10+ · Flask · SQLite
- **Frontend:** Jinja2 templates · vanilla CSS/JS · inline SVG charts (no Chart.js CDN in the app)
- **Spreadsheets:** pandas + openpyxl / xlrd
- **App mode:** single-process Flask server, hidden launcher (pythonw.exe, no console window)

---

## 2. Modules at a glance (navigation)

The sidebar is grouped into categories:

| Section | Pages | Purpose |
|---|---|---|
| **Overview** | Dashboard | KPI cards + 6 charts + recent activity + notifications + date filters |
| **FIFO Billing** | Allocation Details · PO Billing Status · Dispatch-wise Billing · Excess / Overbilling | Allocation audit & tracking |
| **Pending** | Pending PO-wise · Item-wise Pending | What remains unbilled |
| **Reports** | Daily Billing Report · PO-wise Report · Plant-wise Report · Material Group-wise | Business reporting |
| **Ops** | Import Center · Import Logs · Actions · Notifications · Updates · Settings | Data & operations |

Every report table supports **search, status/date filters, sorting, pagination, and column visibility** (with column toggles).

---

## 3. Installation & setup

Requirements: **Python 3.10+** (with "Add Python to PATH" during install).

### Windows (recommended)
1. Install Python 3.10+ from python.org.
2. Copy the `fifo_billing_system/` folder to the PC (e.g. `D:\IMPTNT.X\fifo_billing_system\`). **Never overwrite the existing `data/` folder or `config.json`** — they hold real production data.
3. Double-click `INSTALL_REQUIREMENTS.bat` (pip install requirements).
4. Double-click `START_FIFO.vbs` (hidden launch) or `LAUNCH.bat`.
5. Open `http://127.0.0.1:5000` and log in.

### Manual (any OS)
```bash
cd fifo_billing_system
pip install -r requirements.txt
python app.py
```

### Network access
- App binds to `0.0.0.0:5000` by default (`Host`/`Port` via `config.json` or env `HOST`/`PORT`).
- Other users on the same network: `http://<PC-IP>:5000`.
- Allow Python / port 5000 through Windows Firewall if needed.

### Windows start on boot
1. `Win + R` → `shell:startup`
2. Put a shortcut of `LAUNCH.bat` (or `START_FIFO.vbs`) in that folder.
3. App starts in the background and opens at the login screen on every Windows start.

---

## 4. Launch & login (hidden launch)

The launcher is **intentionally hidden — no console window**:

| File | Role |
|---|---|
| `START_FIFO.vbs` | Hidden launcher — runs `pythonw.exe app.py` (no console) + opens `http://127.0.0.1:5000` in the browser. Sets `FIFO_AUTO_RESTART=0` on the PROCESS environment so Flask's reloader parent/child is suppressed (one clean process). |
| `START_FIFO.bat` / `LAUNCH.bat` | Tiny helpers that just call the VBS launcher. |
| `CREATE_STARTUP_SHORTCUT.vbs` | Creates the Startup folder shortcut. |

### Login screen — split-screen (v2026.12)
- **Left branding panel:** company badge (initial), company name, hero title, glassmorphic live-preview mockup, "Powered By" footer.
- **Right login card:** logo + company name, app heading, **Plant dropdown** (distinct values from schedule + invoice DB, fallback `MAIN PLANT`), **User Name** (preserved on error), **Password with eye toggle** (teal = visible, gray = hidden), **OK / Cancel** buttons, **Recent Updates** box (real `APP_UPDATES` entries with date + description — the updates list auto-renders from code), and a card footer (company + build info + version tag).
- **Fits one screen:** the card and panel are constrained to `calc(100vh - 40px)` with flex layout — no page-level scroll; only the updates list scrolls internally (plus aggressive compact overrides under 820px viewport height).
- Login flow:
  - `config.json` key `login_enabled` (default `true`). `false` → login screen is skipped entirely.
  - Credentials: `app_username` / `app_password` (default `admin` / `admin123` — **change this on PC**).
  - Wrong password → error banner + username kept. Success → session → redirect to `next` (or dashboard). `/logout` clears the session.

---

## 5. Architecture (how it is built)

```
fifo_billing_system/
  app.py           # Flask routes, UI, API, auto-import thread, upload, session, login
  engine.py        # DB, normalization, import, FIFO allocation, reports, Excel, charts, notifications
  config.json      # Runtime config (column mappings, FIFO rules, auto-import, host/port, login)
  process_inbox.py # CLI inbox + allocator + Excel export
  templates/       # base.html, index.html (dashboard), login.html, report.html (all reports),
                   # import_center.html, logs.html, actions.html, notifications.html,
                   # updates.html, settings.html, material_group_report.html
  static/          # (UI uses inline CSS/SVG)
  data/
    fifo.db        # SQLite DB (schedule, invoices, allocations, import_log, party_aliases)
    schedule/      # imported schedule master files
    inbox/         # drop folder for manual/auto import
    processed/YYYY-MM-DD/  # imported files moved here
    error/         # failed inbox files
    output/        # Excel report exports
    logs/          # daily text logs
  START_FIFO.vbs / LAUNCH.bat / START_APP.bat / START_FIFO.bat  # launchers
  CREATE_STARTUP_SHORTCUT.vbs / INSTALL_BOOT.bat / TEST_REPORT.md / README.md / ARCHITECTURE.md
```

### Key runtime mechanics
- **DB connection**: `engine.get_db()` — WAL disabled (Windows/network-share compatibility), `PRAGMA synchronous=NORMAL`.
- **Import lock** (`threading.Lock`) prevents overlapping imports (upload / inbox scan / auto-import / allocate).
- **Auto-import background thread** (`python app.py` or `pythonw`):
  - interval-based (default 30 min, `auto_import_minutes` in config, clamped 5–1440)
  - fixed times (default `09:00`, `17:30` — `auto_import_fixed_times`, parsed via `_parse_fixed_times`)
  - toggleable via `/api/auto-import/toggle`; persisted in settings
  - Overlapping imports prevented by the lock; runs import + optional FIFO auto-allocation (`auto_allocate_on_import`).
- **Auto-restart on file change**: Flask's reloader (`debug=auto_restart, use_reloader=auto_restart`) — governed by `config.json` `auto_restart` (default `true`) or env `FIFO_AUTO_RESTART`. **The VBS launcher forces `FIFO_AUTO_RESTART=0`** so one clean process runs without the parent/child reloader pair. Changes to `config.json` itself need one manual restart.
- **Session/login**: `require_login` `before_request` on all routes except `/` login/logout; session cookie `logged_in` + `username`.

### Database schema (`data/fifo.db`)
| Table | What |
|---|---|
| `schedule` | One row per schedule line. `row_uid` UNIQUE; raw fields + normalized fields (`norm_party`, `norm_item_code`, `norm_description`, `norm_po`, `norm_key`); `dispatch_date_sort`. Indexes on `norm_key`, `norm_po`. |
| `invoices` | One row per billing invoice line. `row_uid` UNIQUE; same normalized model; `bill_date_sort`. Indexes on `norm_key`, `bill_no`. |
| `allocations` | FIFO allocation results: `invoice_id`, `schedule_id`, `allocated_qty`, `allocation_date`, `note`, `UNIQUE(invoice_id, schedule_id)`. Indexes on both. |
| `import_log` | Per-file audit trail: `file_name`, `file_type`, `status` (success/partial/error), `total/imported/duplicate/error_rows`, `message`, `created_at`. |
| `party_aliases` | Reserved (present, not used in matching). |

Migrations run lightweight `ALTER TABLE` passes for older DBs (e.g. adds `schedule.material_group`, `schedule.plant`, `invoices.material_group`).

---

## 6. Import pipeline

Three import paths (all funnel through `import_single_file()`):

| Path | How |
|---|---|
| **UI upload** | Drag & drop CSV/Excel in Import Center or Dashboard → Auto / Schedule / Invoice type select → import + allocation |
| **Inbox drop (manual)** | Put file in `data/inbox/` → click **Scan Inbox & Import** (or run `PROCESS_INBOX.bat`, or `python process_inbox.py`) |
| **Auto-import (background)** | Scheduled thread scans the inbox and imports (writes import_log rows) |

### Import rules (business)
- **Schedule import**: `replace_source=True` — deletes previous rows for the same source file (plus their allocations) before inserting. Then `INSERT OR IGNORE` on `row_uid`.
- **Invoice import**: business `row_uid` built from the configured duplicate keys (default: bill_no + party + po + item + desc + qty + bill_date). `treat_same_bill_as_duplicate` option; in-file duplicates dropped; DB duplicates ignored.
- **File-type auto-detect**: schedule if filename contains "schedule", otherwise invoice.
- After import, files move to `data/processed/<YYYY-MM-DD>/`; failures to `data/error/`.
- FIFO allocation runs automatically if `auto_allocate_on_import` is enabled.

---

## 7. The FIFO allocation engine (core logic)

**Function:** `run_fifo_allocation()` in `engine.py`.

### Inputs
- All schedule rows (`dispatch_date_sort ASC, id ASC`).
- Invoice remaining qty per row = `invoice.qty - sum(allocations.allocated_qty)`.

### Normalization (fresh from raw fields, never relies on stored norms)
- Party: alpha-numeric normalization + compact form.
- Item code: trimmed, upper-cased, whitespace-stripped.
- Description: compact (lowercased, punctuation/space-collapsed).
- PO no: canonical uppercase alphanumeric (strip punctuation, add zeros to digit-only).
- Dates → `YYYY-MM-DD` sort string (`parse_date()` / `date_sort_str()`).

### Match priority (exact, in order)
For each invoice, the engine builds candidate schedule rows across **all eight modes**, reporting the best mode as `match_mode`:

| # | Mode | Key |
|---|---|---|
| 1 | `po_date_item_desc` | normalized PO + PO-date + item + description |
| 2 | `exact_key` | party + item + description |
| 3 | `party_po_item` | party + PO + item |
| 4 | `party_item_code` | party + item |
| 5 | `po_item_code` | PO + item |
| 6 | `party_description` | party + description |
| 7 | `po_description` | PO + description |
| 8 | `party_po_desc` | party + PO + description |

**Union candidates:** the engine collects *all* candidate rows across every mode (not just the preferred ones) — so once preferred rows are exhausted, qty still allocates to remaining schedule rows — in FIFO order. This is what makes **same-day late + same-day-late auto-match** work (invoice billed same day and billed days later both allocate against schedule of the same dispatch date, because candidates come from multiple modes and the PO+item+desc basis).

### Allocation loop (per invoice, invoice order)
1. Compute `remaining = qty - allocated`. Skip if ≤ 0.0001.
2. Find candidates (above). If none → **unmatched** (logged, shown on Excess/Overbilling page).
3. Iterate candidates in FIFO order; `take = min(qty_left, remaining(schedule))`; insert allocation `(invoice_id, schedule_id, take, now, note)`.
4. If invoice still has qty left after all candidates → **overbilled** (logged, shown on the page).

### Insert strategy
```sql
INSERT INTO allocations (invoice_id, schedule_id, allocated_qty, allocation_date, note)
VALUES (?, ?, ?, ?, ?)
ON CONFLICT(invoice_id, schedule_id) DO UPDATE SET
    allocated_qty = allocated_qty + excluded.allocated_qty,  -- cumulative
    allocation_date = excluded.allocation_date,
    note = excluded.note
```
**Known issue:** on re-run, the `ON CONFLICT DO UPDATE` accumulates quantities (no idempotency check). Mitigations: make a backup before re-running, or use the dedicated clear/re-allocate path. The standalone `new allocations only` path was implemented for same-day late auto-match in this project; the raw cumulative behavior remains in the engine (documented, not changed — allocation is business logic).

### Important nuance — Dispatch Date sort
`dispatch_date_sort` (from `dispatch_date`) is the FIFO ordering key. The config exposes both `dispatch_date` and `dispatched_on` columns; ordering still uses `dispatch_date_sort`. `dispatched_on` is rendered/displayed, but not wired as the ordering date (known pending improvement).

---

## 8. Dashboard (`/`)

Rendered with all charts as inline SVG (no external chart lib):

- **KPIs:** Schedule qty (count + value) · Invoice qty · Allocated qty · Pending qty · Distribution of allocations
- **Charts:** Daily Billing/Pending trend (line, 15) · Party-wise Pending (bar, 10) · Item-wise FIFO Allocation (bar, 10) · Monthly Invoice Trend (line, 12) · PO Billing Completion (bar, 10) · Import Performance (bar, 12)
- **Range filters:** Today / This Week / This Month / Custom (`?range=today|this_week|this_month|custom&date_from=..&date_to=..`)
- **Recent activity:** last 8 import logs
- **Notifications:** latest real notifications (link to related page)
- **Auto-refresh `last_refresh` timestamp** · **Date filters read from URL** — all filterable and re-rendered server-side

### Dashboard drilldown (added in v2026.12)
Every chart is clickable → opens the detail table below the chart (same filters) with:
- **View Records button**
- **CSV / Excel download** (`/api/dashboard/drilldown.csv`, `.xlsx`)

---

## 9. Reports & their exact logic

| Report | Logic |
|---|---|
| **PO Billing Status (Pending)** | Per PO/date/party/item/desc: scheduled vs billed vs pending qty, status COMPLETE/PARTIAL/PENDING. |
| **PO-wise Full Report** | Same as above — all POs (not just pending). |
| **Item-wise Pending** | Per item code + description: scheduled, billed, pending qty. |
| **Daily Billing Report** | Daily view: date → invoiced qty, billed how much, pending. |
| **Unmatched / Overbilled** | Invoices with no candidate (name, reason) and overbilled lines (unallocated qty) — the Excess/Overbilling page. |
| **Allocation Detail** | Full audit: invoice → schedule, allocated qty, allocation date, match note. |
| **Dispatch-wise Billing Status** | Same dispatch date → PO(s), scheduled/billed/same-day/late/pending qty, status + PO-list (added v2026.12). |
| **Pending PO-wise** | Pending rows per PO. |
| **Plant-wise Report** | Scheduled/billed/pending per plant (schedule/invoice plant normalized; unmatched = UNASSIGNED). |
| **Material Group-wise** | Same filters split by material group (C/R/A labels). |
| **Excel Export** | `/export` — all reports → one `.xlsx` (formula-safe, `_excel_safe_value()` / `_ultra_safe_excel()`). |

All report pages support: **search, status/date filters, sorting, pagination, column visibility**.

---

## 10. Notifications & activity

`engine.get_notifications(conn, limit=8, stats=stats)` builds real notifications from:
- **Import logs** (success / partial / error / duplicates skipped)
- **Current state alerts**: pending billing, unmatched/overbilling count, allocation active — de-duplicated, sorted newest-first, linked to the related page (e.g. errors → Logs; pending → PO Billing Status)

Notifications page + API (`/api/notifications`) power the bell badge.

---

## 11. Settings (safe UI-editable)

Settings page persists only safe UI keys (**column mappings and FIFO rules remain in `config.json`**):

| Key | Meaning |
|---|---|
| `company_name` | Shown in login + sidebar + Powered By footer |
| `app_title` | Page title + login branding + hero |
| `auto_import_enabled` | On/Off |
| `auto_import_minutes` | Interval (5–1440, default 30) |
| `auto_import_fixed_times` | Comma-separated fixed times (default 09:00, 17:30) |
| `auto_allocate_on_import` | Import auto-runs FIFO allocation |
| `password_change` | Current + new + confirm (≥6 chars) — admin change only |

The page **does not** expose column mappings, `fifo_keys`, `fifo_order_by`, duplicate keys, or login credentials editing (only password change).

---

## 12. Updates (in-app changelog)

`APP_UPDATES` (code-defined in `app.py`) renders in two places:
- **Login page** — "Recent Updates" box (top 12, `u.title` / `u.date` / `u.details`)
- **Updates page + API** — full changelog (`/updates`, `/api/updates`)

Latest entries (v2026.12):
1. Dashboard charts drilldown added
2. Sidebar/UI cleanup and allocation KPI cards
3. Notification slide-in toasts
4. Dispatch-wise Billing Status report
5. Excel export illegal-character fix

---

## 13. Status of the FIFO allocation — known caveats & known issues

This project was built and iterated heavily. Honest summary of where the code sits:

| Item | Status |
|---|---|
| Strict matching (PO + PO-date + item + description) | ✅ implemented, same-day late + same-day-late auto-match |
| Union candidates across match modes (no qty loss) | ✅ implemented |
| Unmatched / overbilled reporting | ✅ implemented |
| Same-day / late flag logic in dispatch-billing status report | ✅ implemented |
| `ON CONFLICT DO UPDATE` cumulative allocation (not idempotent on re-runs) | ⚠️ **known issue** — kept as-is (business logic, do not silently change) |
| `dispatched_on` not wired as ordering date (still uses `dispatch_date_sort`) | ⚠️ known pending item |
| PC-side zero-allocation (same-date) undiagnosed | ⚠️ **known pending issue** — needs PC diagnosis with real data |

**Do not claim the PC is fixed until you verify on PC** — always `POST /api/allocate` on PC DB and inspect `/report/allocation-detail`, then `/api/import-status` + logs.

---

## 14. Deployment notes for PC (`D:\IMPTNT.X\fifo_billing_system`)

**Safe replace/upgrade:** replace `templates/login.html` + `app.py` (+ `engine.py` only if stale) — control the tool with the ZIP, but **never overwrite**:
- `config.json` — company name (NU-CORK PRODUCTS PVT LTD), username/password, port 5000
- `data/` — fifo.db, schedule/invoice files, logs, output

**Never overwrite `data/`** — that's real production data. ZIPs contain sandbox test data.

Deployment sequence:
1. `netstat -ano | findstr ":5000"` → PID
2. Task Manager → Details tab → Command column → find the PID whose command contains `D:\IMPTNT.X\fifo_billing_system…` (pythonw.exe). **Never** kill `PythonManager_*`, Prow File Compressor, Registry, ReasonLabs, PSExpress, or other system processes.
3. Stop stale FIFO process (kill only FIFO `pythonw.exe` + duplicates 11892/11976/9224).
4. Replace the 2–3 files.
5. Relaunch `START_FIFO.vbs` → wait ~5 sec → open browser `http://127.0.0.1:5000`.
6. Ctrl+F5 hard refresh (old cached login screen shows).
7. Verify: login screen (NU-CORK branding / Plant dropdown from real DB / Recent Updates), dashboard KPI numbers, then `/report/allocation-detail` for real allocated rows.

---

## 15. Troubleshooting

| Symptom | Cause / Fix |
|---|---|
| Login screen still shows OLD layout | Stale process still running or browser cache. Kill FIFO `pythonw.exe` (port 5000), relaunch `START_FIFO.vbs`, Ctrl+F5. Replace only templates/login.html + app.py. |
| `GET /login` returns 200 but screen is blank/half-rendered | `templates/base.html` not copied correctly — the login template is standalone so no base needed; check that `login.html` is from the current build. |
| Plant dropdown empty / fallback `MAIN PLANT` | No distinct plants in DB; real data has plant values stored under `plant` column in schedule/invoice. |
| Recent Updates shows empty | Check `APP_UPDATES` in `app.py` — keys must match `u.title` / `u.date` / `u.details`. |
| Import fails silently | Check `data/error/` + `data/import_logs.html` import_log entries (file_type, status, message). |
| Allocation shows 0 after import | `auto_import_fixed_times`/`interval` must be enabled; check `/api/auto-import/toggle` state; run `POST /api/allocate` and look at `allocations_created`. |
| Overlap errors on upload | Import lock busy — wait or retry; logs show who acquired the lock. |
| `port 5000` already in use | Another app (or stale FIFO) is using it. `netstat -ano \| findstr ":5000"` and kill the FIFO one. |
| Login shows old password but app starts | `auto_restart` (debug reloader) caches old code — restart FIFO via vbs. |
| Excel export fails with illegal characters | `export_reports_excel()` applies `_excel_safe_value()` / `_ultra_safe_excel()` sanitization. |

---

## 16. Reference — Config keys (`config.json`)

| Key | Meaning |  |
|---|---|---|
| `app_title` | Branding + login + hero |
| `company_name` | Company in login + footer |
| `schedule_columns` | Column name → expected header map (party_name, item_code, description, qty, unit, po_no, po_date, dispatch_date, entry_date, dispatched_on, remarks, price, material_group) |
| `invoice_columns` | Bill-side map (bill_no, bill_date, party_name, po_no, po_date, item_code, customer_item_code, description, qty, unit, plant, group_name, rate, amount, material_group) |
| `fifo_keys` | Match keys (party_name, item_code, description) |
| `fifo_order_by` | Ordering field (`dispatch_date`; note `dispatched_on` exists but is not the ordering key) |
| `duplicate_invoice_keys` | Business keys for duplicate detection |
| `treat_same_bill_as_duplicate` | Same bill_no = duplicate |
| `auto_allocate_on_import` | Auto-runs FIFO allocation after import |
| `allow_overbilling` | If `false` (default), overbilled invoices are flagged, not negative-allocated |
| `auto_import_enabled` | On/Off |
| `auto_import_minutes` | Interval |
| `auto_import_fixed_times` | Fixed times `["09:00","17:30"]` |
| `port` / `host` | 5000 / 0.0.0.0 |
| `login_enabled` | `true`/`false` |
| `app_username` / `app_password` | admin / admin123 |
| `auto_restart` | `true` (reloader) / `false` |
| `schedule_columns_extra` / `invoice_columns_extra` | Extra column mappings (optional) |

---

## 17. Version history (within this project, till now)

| Version | Changes |
|---|---|
| — (foundations) | Strict FIFO matching, union candidates, same-day/late flags, exact-match priority, same-day auto-match for same-dispatch-date billing, allocation audit (unmatched/overbilled), Excel export sanitization |
| 2026.12 | **Modern split-screen login** (dark teal branding left panel + white login card — the exact markup from the reference) : Plant dropdown (real DB plants), User Name (preserved on error), Password + eye toggle, OK/Cancel, Recent Updates box (real `APP_UPDATES` — 5 entries), Powered By footer — **no page scroll** (responsive, max-height 100vh, flex layout, compact under 820px viewports) · **Dashboard charts drilldown** — clickable chart → detail table + CSV/XLSX export · **Sidebar/UI cleanup** — categories, compact filters, sticky table headers, allocation KPI cards, topbar cleanup · **Notification slide-in toasts** — clickable → related page · **Dispatch-wise Billing Status report** — same-date/party/plant/material group, scheduled/billed/same-day/late/pending, status · **Excel export illegal-character fix** |

---

## 18. Quick reference (URLs)

| URL | Page |
|---|---|
| `/` | Dashboard |
| `/login` | Split-screen login |
| `/report/allocation-detail` | Allocation Audit |
| `/report/po-pending` · `/report/po-all` · `/report/item-pending` | PO status reports |
| `/report/daily-billing` · `/report/dispatch-billing-status` | Daily / Dispatch-wise reports |
| `/report/unmatched` | Excess / Overbilling |
| `/report/pending-po-detail` · `/report/plant-wise` · `/report/material-group` | Pending / Plant / Material group |
| `/import` · `/logs` · `/actions` · `/notifications` · `/updates` · `/settings` | Ops pages |
| `/export` | Excel download |
| `/api/allocate` POST | Manual allocation run |
| `/api/notifications` GET | Real-time notifications |
| `/api/import-status` GET | Import status JSON |
| `/api/dashboard/drilldown` GET | Click-chart drilldown data |
| `/api/updates` GET | Changelog JSON |

---

## 19. Files that do NOT belong here (do not modify casually)

- `data/fifo.db` and every file under `data/` — real production data.
- Any office/system processes or files on the PC (PythonManager, Registry DC, PSExpress, ReasonLabs, Prow File Compressor, cracklure...).
- `config.json` on the PC — keep real company name and credentials.

---

*This guide reflects the code as of the current build. When the app changes significantly, update this guide too.*
