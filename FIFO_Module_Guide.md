# FIFO Billing Tracker — Full Module Guide

> Sab kuch ek jagah: kya hai, kya karta hai, aur kya use karo. Guide covers aapka poora system.

**System name:** FIFO Billing Tracker
**Mode:** Local ERP/Billing workspace (Flask + SQLite, sandbox-safe)
**Default login:** `admin` / `admin123` (Settings → change karte hain)
**Port:** 5000 (default)
**App folder:** `D:\IMPTNT.X\fifo_billing_system\`

---

## 1. App Kya Hai (Overview)

Yeh ek **Daily Billing FIFO Tracker** hai. Iska kaam —

1. **Schedule** file (daily billing schedule) + **Invoice** file (ERP billing extract) ko import karni hai
2. **FIFO allocation** — invoice ko schedule ke schedule rows pe FIFO order mein match karke **billed qty** calculation
3. Reports dikhana — dispatch date, PO, item, plant, material group, pending, overbilling, etc.
4. Excel export karne ka option

### Core Concepts

| Term | Meaning |
|---|---|
| **Schedule** | Daily billing plan — jo items/POs/qty dispatch hogi |
| **Invoice** | ERP/billing extract — jo bills cut hue (bill no, bill date, qty) |
| **Allocation** | Invoice → Schedule link — FIFO order mein |
| **Pending Qty** | Schedule qty − Allocated qty = pending (unbilled) qty |
| **Same-Day Billing** | Invoice bill date == schedule dispatch date |
| **Late Billing** | Invoice bill date > dispatch date (late bill) |
| **Overbilling** | Invoice qty schedule ke pending qty se excess |

---

## 2. App Architecture (Code Map)

```
fifo_billing_system/
├── app.py          → Flask routes (every page + API endpoint)
├── engine.py       → Business logic (import, allocation, reports, export)
├── config.json     → Column mappings, auto-import, login, FIFO rules
├── templates/      → Jinja2 UI (base.html = layout)
├── static/         → CSS/JS assets
├── data/
│   ├── fifo.db     → SQLite database (schedule, invoices, allocations, logs)
│   ├── inbox/      → Drop-folder (auto-import picks up new files)
│   ├── processed/  → Imported files move here (by date folder)
│   ├── error/      → Failed files move here
│   ├── output/     → Excel exports land here
│   └── logs/       → Daily app log files
└── BOOT/ (LAUNCH.bat, START_FIFO.vbs, etc.) → launchers
```

**Stack:** Python + Flask + SQLite + pandas + openpyxl + Bootstrap-style custom CSS
**Auto-import:** every 30 min or at fixed times (09:00 / 13:00 / 17:30 / 21:00) — `data/inbox/` scan

---

## 3. Modules — Sidebar Navigation

### 🔐 Login (before anything)
- URL: `/login`
- Username/password: `admin`/`admin123` by default
- **Settings → Change Password** se change karo (recommended after first use)

### 📊 Overview

#### Dashboard (`/`)
**Purpose:** Live snapshot of everything — at a glance

- **KPI cards** (clickable → related page):
  - Total Schedule Rows + qty
  - Imported Invoice Rows + qty
  - Allocated / Billed Qty (FIFO allocated)
  - **Pending Quantity** + pending PO/item lines
  - Unmatched / Overbilled rows
  - Duplicate Rows Skipped
- **Charts:**
  - Daily Billing vs Pending Quantity (by dispatch date)
  - Party pending (top parties)
  - Item FIFO allocation (top items)
  - Monthly invoice trend (12 months)
  - PO billing completion (%)
  - Import performance
- **Chart drilldown** — click any chart → detail table at bottom → "View Records" button → CSV/Excel export
- **Recent Activity** (last import logs)
- **Notifications & Alerts** (pending, overbilling, FIFO active)
- **Import Control Center** (upload files, scan inbox, auto-import control)
- **Recent Billing Entries**

**Drilldown:** Dashboard charts click → records table (`Chart Drilldown Records`) → `View Records` / export

---

### 🧾 FIFO Allocation & Billing

#### Allocation Details (`/report/allocation-detail`)
**Shows:** Every invoice → schedule linkage — **with exact same-day vs late info**

Columns:
| Column | What it means |
|---|---|
| Bill No / Bill Date | Invoice identity |
| **Billing Day** | `Same Day` (bill date == dispatch date) vs `Late` (bill date > dispatch date) |
| Invoice Party / PO / PO Date | Invoice-side details |
| Invoice Item Code / Description | Invoice line |
| Billed Qty (invoice) | Invoice line qty |
| Schedule Party / PO / PO Date / Dispatch Date | Schedule row details |
| Scheduled Qty | Schedule line qty |
| Allocated Qty | How much was allocated here |
| Balance Qty | Invoice qty − allocated |
| Allocation Status | MATCHED / PARTIAL / OVERBILLED / UNMATCHED |
| Match Type | How it matched (po_date_item_desc / exact_key / party_po_item / po_item_code / party_description / po_description / party_po_desc) |

- **KPI cards at top:** Total invoices, total allocated, matched count, partial, unmatched, overbilled
- Click `Exceed` / `Unmatched` KPI → filtered table

#### PO Billing Status (`/report/po-pending`)
**Shows:** Per-PO billed/pending status
- Party, PO No., Item, Description, Dispatch date, Scheduled Qty, Billed Qty, Pending Qty, Status (COMPLETE/PARTIAL/PENDING)

#### Dispatch-wise Billing (`/report/dispatch-billing-status`)
**Shows:** Per dispatch date — **same-day vs late billing**
- Dispatch Date, Schedule Date, Party, Plant, Material Group, PO count/list, Bills cut, Schedule entries, **Schedule Qty, Same-Day Billed Qty, Late Billed Qty, Billed Qty, Pending Qty, Status**
- **Same-Day Billed Qty** = bills cut on the dispatch date itself
- **Late Billed Qty** = bills cut later than the dispatch date

#### Excess / Overbilling (`/report/unmatched`)
**Shows:** Invoice rows that couldn't be fully matched/allocated
- Unmatched (no match found) + Overbilled (excess qty beyond pending schedule)
- Columns: bill no, bill date, party, PO, item code, description, billed qty, allocated qty, unallocated qty, source file

---

### ⏳ Pending & Backlog

#### Pending PO-wise (`/report/pending-po-detail`)
**Shows:** Schedule lines NOT fully billed — detail-wise
- Schedule date, dispatch date, dispatched on, party, PO, plant, item code, description, material group, unit, Scheduled Qty, Billed Qty, Pending Qty, Status (PENDING/PARTIAL)

#### Item-wise Pending (`/report/item-pending`)
**Shows:** Same party+item across all POs — grouped pending
- Party, Item Code, Description, Unit, PO count, PO list, Scheduled Qty, Billed Qty, Pending Qty

---

### 📈 Analytical Reports

#### Daily Billing Report (`/report/daily-billing`)
Per-day invoice-level view — bill date, bill no, party, PO, item, description, qty, unit, allocated, unallocated

#### PO-wise Report (`/report/po-all`)
Full PO-wise: scheduled vs billed vs pending (+ status)

#### Plant-wise Report (`/report/plant-wise`)
Plant-wise pending/billing: scheduled, billed, pending, status + material group

#### Material Group-wise (`/report/material-group`)
Per material group (CORK/RUBBER/AICELL/NANO/PU/SB):
- Filter by group (dropdown), per-group detail with same-day/late per dispatch date

---

### ⚙️ Operations

#### Import Center (`/import`)
- **Upload Schedule/Invoice files** (CSV/Excel/xlsx) — drag & drop, multiple files, select file type
  - **Schedule** file: filename mein `"schedule"` (e.g. `2026-12-11_schedule_batch.xlsx`) → schedule import
  - **Invoice** file: baaki koi bhi → invoice import
- **Scan Inbox & Import** — import all files from `data/inbox/`
- **Auto-Import** — on/off + interval + fixed times
- Import logs + last import status

#### Import Logs (`/logs`)
Full import log history — file, type, status, total/imported/duplicate/error rows, message, timestamp

#### Actions (`/actions`)
- **Scan Inbox & Import** → buttons
- **Refresh FIFO Allocation** → clears existing allocations + re-runs exact allocation (safe; data untouched)
- **Download Excel Report** → full export
- **Clear Allocations** (only allocations; data intact)
- **Clear All Data** (⚠️ nuclear — deletes all schedule/invoices/allocations/logs)
- Plant-wise status

#### Notifications (`/notifications`)
Real system alerts — from import logs + current state:
- Import success/warning/error (per import run)
- Duplicate detection warnings
- Pending billing alerts
- Unmatched/overbilling alerts
- FIFO allocation active
- Slide-in toasts (sidebar) — click → related page

#### Updates (`/updates`)
App changelog — what changed & when

#### Settings (`/settings`)
**General:** App title, company name (placeholder "Apex Manufacturing Pvt. Ltd.")
**Auto Import:**
- Enable automatic import (toggle switch)
- Interval: 15/30/60 min chips (number input)
- Fixed times (09:00 / 13:00 / 17:30 / 21:00 chips)
**Import Behavior:** Auto-allocate on import (toggle)
**Business Rules (read-only):** FIFO keys, order by, duplicate rule, auto-allocate config
**Security:** Password (new + confirm)
**Unsaved changes** — sticky bar when dirty; Discard (reset) / Save (submit)

---

## 4. FIFO Allocation — Exact Algorithm

### Matching priority (strongest → weakest)
1. **PO No + PO Date + Item Code + Description** (exact, `po_date_item_desc`)
2. **Exact key** (party + item + description)
3. Party + PO No + Item Code
4. Party + Item Code
5. PO No + Item Code
6. Party + Description
7. PO No + Description
8. Party + PO No + Description

**Union allocation** — first mode ko sirf candidates nahi, **sab modes ke candidates** unite hote hain; invoice qty FIFO-order mein allocate hota hai. Remaining qty later modes pe spill hota hai (no orphan qty).

**Order of processing:**
- Schedule: `dispatch_date_sort` ASC (oldest first), then id ASC
- Invoice: `bill_date_sort` ASC, then id ASC

**Rules:**
- Allocated qty never exceeds available schedule qty
- Same `(invoice_id, schedule_id)` pe duplicate allocation → ON CONFLICT merge (allocate + excluded)
- Only **unallocated** invoice qty allocate hota hai (already-allocated qty skip)
- Same-day vs late: `invoice.bill_date_sort == schedule.dispatch_date_sort` → same day
- Overbilling: invoice qty > available schedule qty → overbilled flag
- Unmatched: no candidate found at all → unmatched flag

### Same-day reporting
- **Dispatch-wise Billing** report mein per dispatch date:
  - Same-Day Billed Qty = bills cut on dispatch date itself
  - Late Billed Qty = bills cut after dispatch date
  - Pending Qty = scheduled − billed

---

## 5. Workflow — Naya Sheet Update

```
1. New sheet copy to data/inbox/ (or upload via Import Center)
2. Sheet name mein "schedule" → Schedule import; else → Invoice
3. Scan Inbox & Import (or auto-import) → import + auto-allocate
4. Actions → Refresh FIFO Allocation (clear + re-calculate)
5. Dashboard/Reports verify
```

**Safe re-import:** Schedule files replace by source-file (old rows + allocations deleted). Invoice files are inserted with duplicate-block (INSERT OR IGNORE by business key) — **same invoice re-upload won't duplicate**.

---

## 6. Data Safety

| What | Safe? |
|---|---|
| Schedule/Invoice import | ✅ (dedupe + source-file replace) |
| Refresh FIFO Allocation | ✅ (clears allocations, re-runs FIFO — keeps data) |
| Clear Allocations | ✅ (only allocation table) |
| Clear All Data | ⚠️ — deletes schedule/invoices/allocations/logs |

---

## 7. Quick Reference

| Action | Path |
|---|---|
| Upload files | `/import` (Import Center) |
| Scan inbox | Import Center or Actions |
| Refresh FIFO | Actions → Refresh FIFO Allocation |
| Export Excel | Topbar Export button or Actions → Download Excel Report |
| Logs | `/logs` |
| Settings | `/settings` |
| Password | `/settings` → Security |
| Change tracker company name | `/settings` → General |

---

**Document complete.** Refresh FIFO allocation is the recommended daily routine after each new sheet import.
