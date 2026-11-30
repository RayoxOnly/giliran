# GILIRAN

> *Everyone gets their turn, once, on time.*

**GILIRAN** is a progressive web app (PWA) for closed, list-based aid distributions (zakat, qurban meat, charity packages). Each recipient gets a printed coupon with a unique QR code and a 6-character code. A coupon can be claimed **once**, atomically, and every hand-over is recorded in an append-only ledger and linked to stock, so the final report can be checked rather than trusted.

- **Team:** CACUK (STACK 2026, GDGoC ITB), Case 2: Stronger Communities and Everyday Services
- **Members:** Adhika Ilman Nurhury (leader), Ardhika Raditya, Sebastiano Van Mora Hasugian, Rayhan Anda Zirfa
- **Live prototype:** https://giliran.rayox.dev/
- **Repository:** https://github.com/RayoxOnly/giliran

## Try it

| Item | Value |
| --- | --- |
| URL | https://giliran.rayox.dev/ |
| Judge evaluation access | **No login required** for the live Table 1 scanner (`Qurban Demo`) and digital ticket links below. For the Event Admin Dashboard, judges can self-register an **instant** sandbox account (no email confirmation required) via **Sign Up** at https://giliran.rayox.dev/login (built-in synthetic CSV template included). |

The demo environment holds **synthetic data only**. Do not enter real recipient data in the demo.

### Example codes and links (synthetic data — `Qurban Demo`)

The scanner link below opens **Table 1** of the active `Qurban Demo` event and needs no login. *(Proposal Fig. 2 and the semifinal video showcase a separate synthetic `Zakat Demo` batch.)*

| Item | Value | What you should see |
| --- | --- | --- |
| Table scanner (Table 1) | https://giliran.rayox.dev/desk?t=069b167742fed81d6ecb7e7d2b94e33b | Scanner screen with stock and handed-over counters |
| Unclaimed coupon codes (15 available) | `XGY8YC`, `2DCKME`, `TAY3PG`, `NAS483`, `NZAF3A`, `KDMVDZ`, `KDJBVT`, `57FNYZ`, `H2YCJA`, `4XKP2Y`, `VEWMBH`, `3EUHH9`, `4S7567`, `9TCCY3`, `ZG384G` | Green: hand-over allowed |
| Already claimed coupon code | `ZDWQ74` | Red: already claimed, with time and table |
| Coupon of another table | `D2VNZR` | Yellow: wrong table, shows the correct table |
| Example digital ticket | https://giliran.rayox.dev/ticket?t=ddd977cc5967fd911017cabf828ac3cf | Public ticket with QR code, pickup code, group, wave time, and table |

The demo is shared across judges, so pick any code from the 15 unclaimed codes above. If a code has already been tested by another judge, simply try the next code or create an instant sandbox admin account via **Sign Up** at `/login` (no email confirmation required; built-in synthetic CSV template included).

### Demo event

| Event | What it shows |
| --- | --- |
| Qurban Demo (100 families) | An active event with seven workflow tabs: Recipients, Waves & Tables, Coupons, Stock, Incidents, Audit Logs, and Reconcile & Close (including representative pick-up list and interactive Quick Guide) |

Suggested walkthrough for judges:

1. Sign in or create a sandbox account via **Sign Up** at `/login` and open **My Events** (`/admin/events`).
2. Create an event, import a recipient CSV (or use the built-in template), and generate coupons.
3. Open the table scanner (`/desk?t=TABLE_TOKEN`) on a phone and scan or type a coupon code.
4. Scan the same coupon again, or from a second device, to see the red (already collected) result.
5. Check stock, representative pick-ups, and the reconciliation report from the admin side.

## Feature status

This table mirrors [`STATUS.md`](./STATUS.md) (single source of truth). **Implemented** means the feature runs in the hosted prototype and passed recorded verification; **In Testing** means the feature runs with a documented edge-case limitation or ongoing verification.

| ID | Feature | Status |
| --- | --- | --- |
| F1 | Event setup and CSV import (duplicate and empty-row checks) | **Implemented** |
| F2 | Arrival waves and table assignment | **Implemented** |
| F3 | Coupon generation (QR token via `qrcode.react`, 6-character code, tear-off stub sheet, optional client-side `wa.me` pass link) | **Implemented** |
| F4 | Table scanner (`html5-qrcode`) with green, red, and yellow results + text labels & rate-limit (`006`) | **Implemented** |
| F5 | Atomic one-time hand-over with append-only ledger (`007`), recorded representative pick-up (`collector_name`), incidents, and audit logs (named staff per session planned for Final Day) | **Implemented** |
| F6 | Live stock and dashboard | **Implemented** |
| F7 | Lost-coupon reissue and token revocation | **Implemented** |
| F8 | Three-way reconciliation with CSV export, representative pick-up list (`008`), and printable donor summary (no automatic PDF export) | **Implemented** |
| F9 | Offline table snapshots and sync queue (8/9 cross-device steps passed; see Known Limitations) | **In Testing** |

## Pages

| Route | Description |
| --- | --- |
| `/` | Landing page with interactive workflow preview (labeled simulated), quick overview, and admin sign-in button. Works without Supabase configuration. |
| `/login` | Split-screen sign in and sign up for event admins (Supabase Auth). |
| `/admin/events` | **My Events**, a protected route available only after sign-in, with interactive Quick Guide and representative pick-up table in Reconcile & Close. |
| `/desk` | Table scanner for QR or coupon code, opened with `?t=TABLE_TOKEN` (no login), with Quick Guide and offline snapshot controls. |
| `/ticket` | Public digital ticket, opened with `?t=TICKET_TOKEN` (no login). |

## How it works

```
Set up -> Plan -> Verify -> Hand over -> Reconcile
```

1. **Set up:** the admin creates an event and imports the recipient CSV.
2. **Plan:** the system proposes arrival waves; the admin assigns tables and prints coupons.
3. **Verify:** table staff scan or type the code and see **green** (allowed), **red** (already collected), or **yellow** (wrong table). Every result also has a text label, so it never depends on colour alone.
4. **Hand over:** staff optionally enter a representative's name and press **"Confirm Handover & Tear Stub"**. A PostgreSQL database function (`claim_ticket`) performs the claim atomically, so two devices cannot both succeed. Staff tear off the physical stub.
5. **Reconcile:** stubs, the digital ledger (including representative pick-ups), and the physical stock count are compared in one view, with CSV reconciliation export and a printable donor summary.

Exceptions: a lost coupon is reissued and the old token revoked; a representative pick-up records the collector's name (`collector_name`).

Fraud is deterred and flagged, not eliminated.

## Tech stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS (PWA with service worker and web manifest)
- **Offline:** IndexedDB via Dexie.js (table snapshots and a sync queue)
- **Backend:** Supabase (Auth, PostgreSQL with row-level security, `claim_ticket` RPC for atomic claims, production migrations `001`–`008`)
- **QR:** `qrcode.react` (coupon QR generation) and `html5-qrcode` (in-browser camera scanning)
- **Hosting:** Vercel (frontend), Supabase (backend)

The product contains **no AI feature**.

## Getting started

### 1. Prerequisites

- Node.js LTS (v18+ or v20+) with npm
- Git

```bash
node -v
npm -v
git --version
```

### 2. Install

```bash
git clone https://github.com/RayoxOnly/giliran.git
cd giliran
npm install
```

### 3. Environment

Copy `.env.example` to `.env`:

```bash
# Windows (PowerShell)
Copy-Item .env.example .env

# macOS / Linux / Git Bash
cp .env.example .env
```

Fill in your own Supabase project values:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

The landing page (`/`) runs without these values. Authentication on `/login` and the protected `/admin/events` page need a valid `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

> Only the publishable (anon) key belongs in the frontend. Never commit a service-role key or any other secret to the repository.

### 4. Run locally

```bash
npm run dev
```

Open http://localhost:5173.

### 5. Production build and preview

```bash
npm run build     # compiles TypeScript and creates dist/
npm run preview   # serves the production build locally
```

## Deploy to Vercel

The project includes [`vercel.json`](https://github.com/RayoxOnly/giliran/blob/main/vercel.json) for React Router SPA routing and PWA headers (`sw.js`, `manifest.webmanifest`).

1. Push the code to GitHub, then in [vercel.com](https://vercel.com/) choose **Add New... > Project** and select the `giliran` repository.
2. Build settings: Framework Preset **Vite**, Build Command `npm run build`, Output Directory `dist`.
3. Before deploying, add the environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Click **Deploy**.
5. In the Supabase dashboard open **Authentication > URL Configuration** and add the Vercel domain (for example `https://giliran.vercel.app`) to **Site URL** and **Redirect URLs**.

## Testing and validation

Early tests were run by the team on the hosted prototype and Supabase staging with **synthetic data** and a small number of users. They are early indications, not a substitute for a real-event pilot.

| Test | Result |
| --- | --- |
| Atomic claim (parallel load test against Supabase PostgreSQL) | **PASS** — 50 synthetic tickets × 10 concurrent `claim_ticket` calls (**500 total RPCs**) yielded **50 `SUCCESS`**, **450 `ALREADY_CLAIMED`**, **0 double winners**, **0 errors**, consistent stock decrement (`60 → 10`), and **idempotency PASS** ([`docs/tests/parallel-claim-2026-11-28.json`](./docs/tests/parallel-claim-2026-11-28.json)). |
| Fraud, rate-limit & ledger hardening | Migrations `006` (per-table manual rate-limit: 10 invalid attempts/60s → 5-min block), `007` (append-only `handovers` triggers & `ON DELETE RESTRICT`), and `008` (representative view in Reconcile & Close) merged to `main` and live in Supabase Production; green/red/yellow & representative flows verified on `giliran.rayox.dev`. |
| Usability (four first-time, non-technical users) | **PASS** — 4/4 student volunteers outside the dev workflow completed all **20/20** mobile tasks independently without assistance (`8–33 s` per task, overall mean **16.0 s** on synthetic data; [`docs/tests/usability-and-offline-2026-11-28.md`](./docs/tests/usability-and-offline-2026-11-28.md)). |
| Cross-device offline sync (Android Chrome & iOS Safari) | **8/9 steps passed** on both Android Chrome and iOS Safari with zero duplicate syncs ([`docs/tests/usability-and-offline-2026-11-28.md`](./docs/tests/usability-and-offline-2026-11-28.md)). *Open failure (Step 5, scheduled for 7–16 Dec fix):* scanning another table's coupon while offline returns Red (`COUPON NOT FOUND`) instead of Yellow (`WRONG TABLE`) because local IndexedDB snapshots store active-table coupons only. |
| Controlled 30-package simulation (Manual Paper/Excel vs. GILIRAN) | **Measured (team-run internal simulation on synthetic data, not a field pilot; excludes CSV setup & printing):** Combined time fell **61%** (`27m 55s → 10m 55s`): desk serving `18m 40s (37.3s/pkg) → 9m 10s (18.3s/pkg)`, reconciliation `9m 15s → 1m 45s` (**-81%**), missed errors `1 vs. 0` ([`docs/tests/simulation-30pkg-2026-11-28.md`](./docs/tests/simulation-30pkg-2026-11-28.md)). *Note:* Our 10 Nov abstract planned a simulation with ≥30 live participants; due to semifinal build time constraints, that counterbalanced ≥30-participant session is rescheduled to 7–16 Dec. |

Planned: a small real-event pilot (~100 packages). Telkom University mosque management expressed verbal interest during an in-person conversation; no pilot is agreed yet.

Real-event queue-time improvements remain **unmeasured in live community deployments** (only measured in our controlled 30-package team simulation).

## Known limitations

- **Offline cross-table classification:** When completely offline, scanning a coupon assigned to another table returns Red (`COUPON NOT FOUND`) instead of Yellow (`WRONG TABLE`) because per-table IndexedDB snapshots store only active-table tokens for storage efficiency and data minimization. Resolves accurately once reconnected.
- No `staff_id` / named staff attribution per session recorded in `handovers` yet (Final Day task 1).
- No auditor role and no read-only donor link without PII yet (Final Day task 2).
- No dedicated admin screen to resolve offline sync conflicts yet (Final Day task 3).
- No automatic PDF export (uses CSV reconciliation export and printable donor summary).
- Validation so far uses synthetic data; there is no real-event measurement yet.
- Out of scope: eligibility decisions (the organizer's list is the source of truth), payments, identity-card scanning, and native mobile apps.

## Privacy and data

- Only minimal organizer-provided fields (`name`, `group_id`, optional `phone` and `family_size`) are collected; no identity-card numbers or images.
- Access is limited by role and event through row-level security; data is sent over HTTPS.
- Organizers can close events with data retention controls (`close_event_with_retention` mode `anonymize` replaces `recipients.name` with `Recipient #001`, clears `phone`, and revokes all desk links).
- **Residual privacy limit:** `handovers.collector_name` is currently retained unmasked because `handovers` is append-only (identical to Proposal §6.3).
- Demonstrations use synthetic data. Real use requires the organizer's own consent and notice.

## Third-party resources

React, Vite, Tailwind CSS, Dexie.js, Supabase (PostgreSQL, Auth, RLS), `qrcode.react`, and `html5-qrcode` are used under their public licenses. The solution design, data model, claim logic, and application are developed by the registered team members.

## AI assistance disclosure

| Tool | Role & Team Verification Responsibility |
| --- | --- |
| Antigravity (Google) | AI coding assistant used across initial prototype scaffolding and semifinal hardening to draft React/TypeScript frontend components, PostgreSQL schema and RPC migrations (`001`–`008`), and the Node.js parallel load-test script based on the team's workflow and schema specifications. Rayhan reviewed, tested in staging, and deployed all SQL migrations and RLS policies; Ardhika and Adhika reviewed, edited, and verified all frontend screens and test scripts. |
| Claude (Anthropic) & ChatGPT (OpenAI) | Used to structure proposal sections, copy-edit English prose, format test templates, and run rubric/consistency audits against the handbook and abstract. The team supplied all survey data, interview notes, stopwatch measurements, and design decisions, and reviewed every line. |

**Note on 10 November abstract:** Our abstract statement "We do not plan to use AI" referred solely to product features (GILIRAN contains no AI features inside the product); during development and documentation, the team used AI coding and writing assistants as disclosed above. Identical AI assistance disclosure is published in the semifinal proposal (§7.2).

## Team contributions

| Member | Role | Contribution |
| --- | --- | --- |
| Adhika Ilman Nurhury (leader) | Project lead, proposal, video, workflow | Leads the project, designed the 5-stage workflow, co-wrote the proposal with Sebastiano, produces the team video, reviewed UI updates, and specified/executed the 500-call staging load test (script drafted with Antigravity) |
| Sebastiano Van Mora Hasugian | Proposal and documentation | Co-wrote the proposal, maintains `STATUS.md`, references, competitive research, test-log traceability, and Final Day audit QA |
| Rayhan Anda Zirfa | Backend | Specified PostgreSQL schema and RLS model; reviewed, tested in staging, and deployed migrations `001`–`008` (drafted with Antigravity: atomic `claim_ticket`, rate limit, append-only ledger, representative RPC) |
| Ardhika Raditya | Frontend & QA | Built, reviewed, and refined admin screens, table scanner, green/red/yellow feedback, cross-device offline & usability testing, screenshots |

## Versions & Final Day plan

Tag `semifinal-v1` marks the **Semifinal submission freeze**. Following the 7–16 Dec product improvement sprint (offline Step 5 fix, automated cross-owner RLS test, 500-ticket scale test, counterbalanced ≥30-participant simulation), the **Final Day starting commit/tag** will be recorded at Final Day check-in before completing the 3 planned Final Day tasks:
1. Named staff attribution per session in the `handovers` ledger.
2. Read-only auditor/donor link without PII.
3. Admin offline conflict resolution screen (cut-line).

| Item | Value |
| --- | --- |
| Semifinal freeze tag | `semifinal-v1` (on `main`) |
| Final Day starting commit/tag | `TBD at Final Day check-in (post 7–16 Dec sprint)` |
| Final version (commit or tag) | `TBD at Final Day cutoff` |
| Changes made during the Final Day session | `TBD` |

## Project links

- Live prototype: https://giliran.rayox.dev/
- Source code: https://github.com/RayoxOnly/giliran
- Competition: STACK 2026 by GDGoC ITB
