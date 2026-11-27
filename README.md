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
| Demo admin account | `admintest@gmail.com` |
| Demo password | `admin123` |

The demo account holds **synthetic data only**. Do not enter real recipient data in the demo.

### Example codes and links (synthetic data)

The scanner link below opens **Table 1** and needs no login.

| Item | Value | What you should see |
| --- | --- | --- |
| Table scanner (Table 1) | https://giliran.rayox.dev/desk?t=95313e612db977c1edb66d948031441e | Scanner screen with stock and handed-over counters |
| Unclaimed coupon code | `S359FR` | Green: hand-over allowed |
| Already claimed coupon code | `M29MHN` | Red: already claimed, with time and table |
| Coupon of another table | `8BRDWY` | Yellow: wrong table, shows the correct table |
| Example digital ticket | https://giliran.rayox.dev/ticket?t=2223e1c64efcfa02da929b3064ddf214 | Public ticket with QR code, pickup code, group, wave time, and table |

The demo is shared, so another visitor may already have claimed `S359FR`. If it shows red, open the **Coupons** tab of the event in the admin area and pick another unclaimed coupon.

### Demo event

| Event | What it shows |
| --- | --- |
| Qurban Demo (100 families) | An active event with seven workflow tabs: Recipients, Waves & Tables, Coupons, Stock, Incidents, Audit Logs, and Reconcile & Close |

Suggested walkthrough for judges:

1. Sign in at `/login` and open **My Events** (`/admin/events`).
2. Create an event, import a recipient CSV, and generate coupons.
3. Open the table scanner (`/desk?t=TABLE_TOKEN`) on a phone and scan or type a coupon code.
4. Scan the same coupon again, or from a second device, to see the red (already collected) result.
5. Check stock and the reconciliation report from the admin side.

## Feature status

Status as of the semifinal submission. "Implemented" means the feature runs in the hosted prototype.

| ID | Feature | Status |
| --- | --- | --- |
| F1 | Event setup and CSV import (duplicate and empty-row checks) | Implemented |
| F2 | Arrival waves and table assignment | Implemented |
| F3 | Coupon generation (QR token, 6-character code, tear-off stub sheet) | Implemented |
| F4 | Table scanner with green, red, and yellow results | Implemented |
| F5 | Atomic one-time hand-over with recorded representative pick-up; incidents and audit logs per event | Implemented |
| F6 | Live stock and dashboard | Implemented |
| F7 | Lost-coupon reissue and token revocation | Implemented |
| F8 | Reconciliation and report export | Implemented; testing in progress |
| F9 | Offline table snapshots and sync | Implemented; testing in progress |

## Pages

| Route | Description |
| --- | --- |
| `/` | Landing page with a short description of GILIRAN, the workflow, and the admin sign-in button. Works without Supabase configuration. |
| `/login` | Sign in and sign up for event admins (Supabase Auth). |
| `/admin/events` | **My Events**, a protected route available only after sign-in. |
| `/desk` | Table scanner for QR or coupon code, opened with `?t=TABLE_TOKEN` (no login). |
| `/ticket` | Public digital ticket, opened with `?t=TICKET_TOKEN` (no login). |

## How it works

```
Set up -> Plan -> Verify -> Hand over -> Reconcile
```

1. **Set up:** the admin creates an event and imports the recipient CSV.
2. **Plan:** the system proposes arrival waves; the admin assigns tables and prints coupons.
3. **Verify:** table staff scan or type the code and see **green** (allowed), **red** (already collected), or **yellow** (wrong table). Every result also has a text label, so it never depends on colour alone.
4. **Hand over:** staff press "Handed over". A database function performs the claim atomically, so two devices cannot both succeed. Staff tear off the physical stub.
5. **Reconcile:** stubs, the digital ledger, and the physical stock count are compared in one report.

Exceptions: a lost coupon is reissued and the old token revoked; a representative pick-up records the collector's name and relation.

Fraud is physically prevented and digitally flagged, not eliminated.

## Tech stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS (PWA with service worker and web manifest)
- **Offline:** IndexedDB via Dexie (table snapshots and a sync queue)
- **Backend:** Supabase (Auth, PostgreSQL with row-level security, database functions for atomic claims)
- **QR:** QR code libraries for generation and in-browser scanning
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

Early tests were run by the team on the hosted prototype with **synthetic data** and a small number of users. They are early indications, not a substitute for a real event.

| Test | Result |
| --- | --- |
| Atomic claim: several devices claim the same coupon at the same moment | Passed; only one claim succeeded |
| Fraud scenarios: copied coupon, wrong table, revoked token, lost coupon, representative pick-up | Passed; each case gave the intended result |
| Usability: four first-time, non-technical users | All four were able to use the app |

Still in progress: testing of the report (F8) and offline mode (F9) across devices.

Planned: a labeled simulation with at least 30 participants (manual vs GILIRAN), and a small real-event pilot. Telkom University mosque management expressed interest during an in-person conversation; no pilot is agreed yet.

Targets that have **not** been measured yet: faster import-to-report than manual recap, and stock variance of 1% or less.

## Known limitations

- Offline behavior can differ between phones and browsers; cross-device testing is still in progress.
- Validation so far uses synthetic data; there is no real-event measurement yet.
- Out of scope: eligibility decisions (the organizer's list is the source of truth), payments, identity-card scanning, and native mobile apps.
- A copied coupon used first can turn away the real recipient. Mitigation: staff see the recipient name on a green result, conflicts are flagged, and the coupon is revoked and reissued.

## Privacy and data

- Only a name and the fields the organizer already holds are collected; no identity-card images.
- Access is limited by role and event through row-level security; data is sent over HTTPS.
- Organizers can delete recipient personal data after the final report.
- Demonstrations use synthetic data. Real use requires the organizer's own consent and notice.

## Third-party resources

React, Vite, Tailwind CSS, Dexie, Supabase (PostgreSQL, Auth), and QR code libraries are used under their public licenses. The solution design, data model, claim logic, and application are developed by the registered team members.

## AI assistance disclosure

| Tool | Role |
| --- | --- |
| Antigravity (Google) | AI coding assistant that helps with programming. The team reviews and tests the code and remains responsible for all of it. |
| Claude (Anthropic) | Brainstorming ideas, helping draft the proposal, and checking it for consistency with the handbook. |

The product itself contains no AI feature.

## Team contributions

| Member | Role | Contribution |
| --- | --- | --- |
| Adhika Ilman Nurhury (leader) | Project lead, proposal, video, workflow | Leads the project, writes the proposal with Sebastiano, produces the team video, designs the workflow, supports coding |
| Sebastiano Van Mora Hasugian | Proposal and documentation | Co-writes the proposal, maintains references, evidence, and documentation, supports test scenarios |
| Rayhan Anda Zirfa | Backend | Database schema, row-level security, atomic claim function, ledger, reconciliation logic |
| Ardhika Raditya | Frontend | Admin screens, table scanner, green/red/yellow feedback, hand-over usability |

## Versions (Final Day)

To be filled in at check-in and at the cutoff, as required by the competition handbook.

| Item | Value |
| --- | --- |
| Starting version (commit or tag) | `TBD at Final Day check-in` |
| Final version (commit or tag) | `TBD at cutoff` |
| Changes made during the Final Day session | `TBD` |

## Project links

- Live prototype: https://giliran.rayox.dev/
- Source code: https://github.com/RayoxOnly/giliran
- Competition: STACK 2026 by GDGoC ITB