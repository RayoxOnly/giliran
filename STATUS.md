# GILIRAN: Feature Status (Single Source of Truth)

Last updated: 28 Nov 2026, 21:00 WIB | Build: https://giliran.rayox.dev/ (`main`; tag `semifinal-v1` at Sunday Code Freeze)
Owner: Sebastiano. Cover, proposal, README, web deck, and video quote this file only.

**Definitions:**

* **Implemented**: runs in the hosted prototype (`main`) and passed recorded verification/tests.
* **In Testing**: runs in the hosted prototype, with a documented edge-case limitation or ongoing verification.
* **Planned**: not built yet (scheduled for Final Day).

| ID | Feature | Status | Evidence / Notes |
| --- | --- | --- | --- |
| F1 | Event setup and CSV import | **Implemented** | Event creation, CSV validation, and duplicate/incomplete-row flags verified live on `giliran.rayox.dev` (synthetic batches). |
| F2 | Waves and tables | **Implemented** | Arrival-wave calculation and per-table desk links verified on synthetic batches; live-event queue impact remains to be measured in a field pilot. |
| F3 | Coupon generation (QR, 6-character code, stub) | **Implemented** | Printable coupon with QR (`qrcode.react`), 6-character code (31-char alphabet, approx. 887.5M combinations), and tear-off stub verified live. |
| F4 | Table scanner (green / red / yellow, text label) | **Implemented** | Scanning via `html5-qrcode` + manual 6-char fallback with Production rate-limit (`006`: 10 invalid tries/60s triggers a 5-min block). 4 first-time non-technical student testers completed 20/20 mobile tasks unassisted (8–33s, mean 16.0s; `docs/tests/usability-and-offline-2026-11-28.md`). |
| F5 | One-time atomic hand-over | **Implemented** | Online PostgreSQL `claim_ticket` RPC & append-only `handovers` ledger (`007`: triggers + `ON DELETE RESTRICT` live in Production). Real Supabase staging load test passed: 50 tickets × 10 concurrent calls (500 RPCs) = 50 `SUCCESS`, 450 `ALREADY_CLAIMED`, 0 double winners, stock `60 -> 10`, idempotency PASS (`docs/tests/parallel-claim-2026-11-28.json`). Named staff per session is NOT recorded yet (Final Day task 1). |
| F6 | Live stock and dashboard | **Implemented** | Real-time stock decrement (`stock_movements`) and wave/table progress verified live on `giliran.rayox.dev` and during 500-RPC load test. |
| F7 | Reissue and revoke | **Implemented** | Lost-coupon revocation, reissue versioning, and representative pick-up logging (`008` representative table live in Reconcile & Close) verified manually on `giliran.rayox.dev`. |
| F8 | Reconciliation and report | **Implemented** | Three-way reconciliation (stubs, ledger, physical stock) with CSV export, representative list (`008`), and printable donor summary (no automatic PDF export). Verified in controlled 30-package team simulation (-81% reconciliation time: `9m 15s -> 1m 45s`; `docs/tests/simulation-30pkg-2026-11-28.md`). |
| F9 | Offline mode | **In Testing** | Per-table snapshots (IndexedDB / Dexie.js, first names only) and queued claims synced with conflict flags. Android Chrome & iOS Safari 9-step protocol passed **8/9 steps** with 0 duplicate syncs (`docs/tests/usability-and-offline-2026-11-28.md`); Step 5 failed (offline cross-table scan returns Red `COUPON NOT FOUND` instead of Yellow `WRONG TABLE` — zero-PII routing index fix scheduled 7–16 Dec). |

## Not Built Yet (Final Day Tasks)

| # | Task | Status |
| --- | --- | --- |
| 1 | Named staff attribution per session recorded in the `handovers` ledger (`staff_id` / staff name) | **Planned** |
| 2 | Read-only auditor/donor link without personally identifiable information (PII) | **Planned** |
| 3 | Dedicated admin screen to resolve offline sync conflicts | **Planned** |

## Known Limitations

* **Offline cross-table classification:** When completely offline, scanning a coupon assigned to another table returns Red (`COUPON NOT FOUND`) instead of Yellow (`WRONG TABLE`) because per-table IndexedDB snapshots store only active-table tokens for storage efficiency and data minimization. Resolves accurately once reconnected.
* No `staff_id` / named staff attribution per session recorded in `handovers` yet (Final Day task 1).
* No auditor role and no donor-facing read-only link without PII yet (Final Day task 2).
* No dedicated admin conflict-resolution screen for offline syncs yet (Final Day task 3).
* No automatic PDF export (uses CSV reconciliation export and printable donor summary).
* Real-event queue-time improvements remain unmeasured in live deployments (our 30-package simulation was a controlled team-run simulation on synthetic data, not a field pilot).
* No real-event measurement yet; all tests so far used labeled synthetic data.

## Wording Rules

* Do not describe a feature as "Implemented" unless it is marked **Implemented** in this table.
* **Gate 2 (Sunday, 12:00 WIB):** If a feature has not passed its recorded test by Sunday 12:00 WIB, mark it **In Testing** here first, then cut the claim from the Cover, Proposal, README, Web Deck, and Video script.
* Never publish demo credentials in public files. Demo credentials are shared with judges via a secure channel.
