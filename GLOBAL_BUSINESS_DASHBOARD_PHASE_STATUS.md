# Global Business Dashboard — Phase-wise Implementation Status

**Status date:** 2026-12-11 (local project status review)  
**Main project:** `/home/user/fifo_billing_system`  
**Separate Data Quality development copy:** `/home/user/fifo_data_quality_dev`  
**Purpose:** Read-only inspection and status reporting only. No production migration, deployment, or production-data edit was performed.

## Executive summary

The existing Flask/SQLite FIFO website and its Global Dashboard were preserved. The main project already contains the original dashboard/report routes plus separately named **Demo Mode** and **Live Mode** business-intelligence views. Live BI queries use a read-only adapter; the Demo database is separate and labeled fictional. The project is **not yet a complete implementation of the requested phases**: date eligibility is not enforced in FIFO allocation, a validation/approval gate is not connected to the 30-minute import scheduler, FX/currency persistence is absent from the invoice schema, and Windows/LAN deployment testing is unverified.

The existing isolated Data Quality prototype has staged the two supplied CSVs in its own support DB: 82 dispatch-date rows and 30,191 currency rows, all pending review. The currency CSV's INR values were retained only as unverified source data; canonical currency remains blank. These are review candidates, **not production imports**.

## Inspection and verification performed

- Inspected `/home/user/fifo_billing_system` source, existing Global BI implementation/merge reports, architecture and test report; inspected the separate Data Quality dev copy and its source-staging reports.
- Ran from the main project: `python -m unittest discover -s tests -v` → **7 passed**. This includes the actual Live BI production DB smoke test, which uses read-only access and checks the DB hash before/after.
- Python compilation passed for `app.py`, `engine.py`, `global_bi_demo.py`, `global_bi_live.py`, and `tests/test_global_bi_modes.py`.
- Production SQLite was opened read-only; `PRAGMA integrity_check` returned `ok`.
- Production DB SHA-256 before and after the test run: `e741bc7c28cf808077619fddaa67ff0b927e06543d3edde4010478428a2256c3` (unchanged).
- Read-only snapshot counts: `schedule` 30,026; `invoices` 30,944; `allocations` 38,823; `import_log` 4; `countries` 2; `states` 28; `cities` 353; `invoice_geo` 30,944; `party_geo` 830.
- Current DB file integrity and read-only tests do not constitute a Windows/LAN or end-to-end FIFO regression certification.

## Phase status

| Phase | Status | Findings |
|---|---|---|
| **1 — Data validation** | **Partial** | Separate QA workflow supports staging, human corrections with evidence/reason, audit, duplicate review, and synthetic checks for incomplete dates, blank currency, scientific notation, and item-master mismatches. The supplied dispatch CSV (82 rows) and `Blank_Currency_Rows.csv` (30,191 rows) are staged in QA only; all are pending. The Accounts confirmation workbook is still absent. No full reconciliation of the source rows against the live ERP, complete real-source item-code investigation, or final exception package has been approved/completed. |
| **2 — Test DB migration** | **Not started as a FIFO DB migration** | A separate Data Quality support DB exists; it contains staging, audit and reference tables and has not altered the ERP schema. The user confirms Step 1 backup/restore/dry-run and reconciliation were completed; this review did not repeat or recreate that backup. No schema migration was applied to a restored production-equivalent FIFO DB; no production change has been made. Currency/FX persistence tables, migration-level comparison outputs, and migration rollback testing remain pending. |
| **3 — FIFO regression** | **Pending** | The existing `run_fifo_allocation()` engine was not changed. It orders invoice processing by bill date and schedule rows by `dispatch_date_sort`; it does **not** currently filter a schedule candidate by `invoice date >= DISPATCHED ON`. There is no regression result for this new eligibility condition, multiple eligible invoices, or before/after historical allocation comparison on a restored full-size copy. No historical allocation was recalculated during this review. |
| **4 — Global Business Dashboard** | **Partially implemented in existing website** | Original `/global-dashboard` and section/report routes remain. Additional `/global-bi-demo` and `/global-bi-live` pages/APIs/Excel exports exist; routes are role-guarded and Live Mode is read-only. Existing live geography sidecars support drill-down for mapped records; unknown records are not assigned guessed locations. The current reference set has only 2 country categories (including an “Other Countries” aggregate), not validated country-by-country foreign destinations. Map marker coordinates are illustrative, not boundaries. Currency-wise/INR-converted reporting and integrated pending-validation exception views remain incomplete. |
| **5 — ERP and automation** | **Partial / key gates missing** | Existing CSV/XLSX import paths, duplicate row keys, import logs, import lock, and the existing scheduler are present. The 30-minute scheduler has not been given a Data Quality validation/approval preflight, nor tested for safe retry/failure alerts with that gate. Existing `replace_source` paths can delete same-source schedule/invoice rows and their linked allocations on re-import; this behavior must be addressed in the test-copy design before any workflow is allowed to risk historical allocations. The live invoice table has no currency or FX-rate columns; daily FX and historical rate storage are not implemented. |
| **6 — Production deployment** | **Not verified / not authorized** | No Windows office-PC, LAN, role matrix, scheduler-gate, backup/rollback, or full local deployment sign-off was performed in this review. Existing deployment instructions are present, but documentation is not a successful deployment test. No production migration or deployment was started. |

## Phase 1 source-specific findings

### Dispatch-date CSV
- `82_incomplete_DISPATCHED_ON_dates.csv`: 82 source rows, all marked `FLAG_DO_NOT_IMPORT`.
- Raw date cells include four-digit years, but parsed date, verified date, verification document, and verifier fields are blank. The source rows remain pending; raw dates were not treated as verified.
- QA staging report: `fifo_data_quality_dev/DATA_QUALITY_SOURCE_STAGING_REPORT.md`.

### Currency CSV
- `Blank_Currency_Rows.csv`: 30,191 source rows; source status counts are 26,011 `SKIP_ALREADY_IN_DATABASE`, 2,428 `ADD_CANDIDATE`, and 1,752 `SKIP_DUPLICATE_IN_SOURCE`.
- Every row carries `currency_code=INR`, while its source flags say “Blank currency: manual validation; do not assume INR.” In QA, INR is retained as unverified raw source and canonical currency stays blank. No status was treated as approval and no rows were discarded.
- Raw bill-date text is retained without normalization pending confirmation of its date convention.
- QA staging report: `fifo_data_quality_dev/DATA_QUALITY_CURRENCY_STAGING_REPORT.md`.
- The requested `Currency_Validation_Accounts_Workbook.xlsx` has not been supplied; Accounts currency confirmation is therefore not established.

## Important risks and design constraints

1. **Dispatch-date eligibility is a new allocation rule.** The existing engine does not currently enforce it. It must first be implemented and compared on a verified test copy, with missing/ambiguous dates held for review rather than guessed.
2. **Existing allocation deletion behavior:** schedule/invoice replace-source import code deletes linked allocations for rows replaced from that source. This is incompatible with a blanket “preserve all historical allocations” requirement unless the migration/import approach prevents it or an explicit recovery plan is accepted.
3. **Date parsing:** existing import sorting normalizes date text separately from `DISPATCHED ON`; incomplete-year handling has not been certified as a manual-validation gate.
4. **Matching behavior:** current FIFO uses an ordered set of match modes, including legacy fallbacks beyond Party + PO + Item Code. Preserve the complete current behavior unless an approved change defines otherwise.
5. **Currency/FX:** the current `invoices` schema stores rate/amount but no currency code or FX-rate history. Do not convert stored historical amounts or infer INR.
6. **Baseline reconciliation:** the older `TEST_REPORT.md` records 65,956 schedule rows and 34,239 allocation rows from an earlier validation snapshot; the current read-only DB snapshot is 30,026 schedule rows and 38,823 allocations. These are different snapshots and must be reconciled to the reviewed baseline before Phase 3 comparison or migration.
7. **Geography:** only validated mappings should be surfaced; unknown country/state/city stays blank. Existing map coordinates are illustrative, not administrative boundaries.
8. **Data Quality documentation:** some older prototype notes predate the newly supplied CSVs. Current source-specific reports are the authority for the 82-row and 30,191-row staging outcomes.

## Approvals and inputs needed before later gates

- **No production migration/deployment approval is assumed.** Separate explicit written approval remains required before either action.
- Supply the actual Accounts-confirmation workbook or authorized invoice-level evidence, and resolve the CSV's INR-versus-blank flag conflict through Accounts review.
- Provide authoritative source documents/verifiers for the 82 dispatch dates; do not approve from raw dates alone.
- Confirm source date formats/columns for invoice date and `DISPATCHED ON`, plus expected hold behavior when either value is missing or invalid.
- Confirm the baseline database/snapshot used for historical allocation comparison and which existing reports are acceptance criteria.
- Select an FX source/provider and accounting policy (base currency, effective timestamp, historical-rate treatment, weekends/retries) before designing daily FX storage.
- Provide/approve validated geography source mappings for non-domestic destinations; no location will be inferred from currency or address.
- Approve a test-copy design for import idempotency, scheduler preflight/rollback, and how to preserve existing allocations on source refresh.

## Recommended next sequence (still test-copy only)

1. Reconcile the current project/DB snapshot to the reviewed Step 1 backup and allocation baseline; record table counts, hash and restore evidence.
2. Complete Phase 1 exception review using the Accounts workbook and dispatch evidence; report added/skipped/flagged/rejected candidates without applying them.
3. On a separate verified restore, add/version staging and currency/FX support structures; test source tracking, duplicate review, rollback and table-count preservation.
4. Implement the invoice-date-versus-dispatch-date eligibility gate behind tests, retaining the existing matching priority and allocation algorithm. Compare historical allocation rows and totals before/after without recalculating production history.
5. Extend dashboard reports only after validated data mappings and FX policy are approved; then test Windows/LAN behavior and roles.
6. Prepare production-readiness and migration reports for review. Stop before any production migration or deployment until separate written approval is received.
