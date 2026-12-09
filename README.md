# Vouch — CS 4800 Assignment 2 (UI)

Peer tutoring marketplace with a verifiable reputation record. This branch (`UI`) contains the **customer-facing front end**: React 19 + TypeScript + Vite, styled with plain CSS in the Vouch design language (forest green / cream, DM Sans + Playfair Display).

The UI talks to the API in `server/` for everything: accounts, requests, matching, bookings, the ledger and disputes. Nothing is mocked in the browser any more.

## Run it

Two terminals, API first:

```bash
# 1. API (http://localhost:4000/api)
cd server
npm install
cp .env.example .env      # SEED_DEMO=true creates the demo accounts
npm run dev

# 2. UI (http://localhost:5173)
npm install
npm run dev
```

Vite forwards `/api` to `localhost:4000` (`vite.config.ts`), so no CORS setup is needed. To point the UI at an API elsewhere, set `VITE_API_URL` (e.g. `https://staging.example.edu/api`) before `npm run build`. If the API isn't running, the UI shows a banner saying so.

Sign in with any demo account on the Sign-in page (password `vouch-demo-1` for all of them), and switch accounts any time from the avatar menu. To start over, stop the API and delete `server/.data/`.

## What's in the UI

| Screen | Route | Role | Covers (SRS / backlog) |
|---|---|---|---|
| Landing | `#/` | public | Value proposition, how it works, ledger explainer |
| Sign in | `#/signin` | public | Email + simulated campus SSO, role-based demo accounts (B2) |
| Student home | `#/home` | student | Next session, actions needed, “topics to revisit” from session summaries (D7) |
| Get help | `#/request` | student | Free-text AI intake → structured request fields (D0, D3) |
| Matches | `#/matches` | student | Ranked tutors with visible score breakdown and explanation (D4, D5, D6) |
| Request a session | modal | student | Pick a slot from the tutor’s availability vs. your own (E2) |
| Sessions | `#/sessions` | student, tutor | Booking lifecycle request → accept → session → both confirm → review (E1–E3) |
| Review | modal | student | Only on attested sessions, appended to the ledger (F4) |
| Report a problem | modal | student, tutor | Dispute filing, recorded on the ledger (G1) |
| Tutor profile | `#/tutor/:id` | all | Verified coursework, availability, reputation record + verify |
| Tutor home | `#/home` | tutor | Incoming requests, upcoming sessions, record status |
| Courses & availability | `#/profile` | tutor, student | Coursework editor, topics, drag-to-edit weekly availability grid (B3, C1) |
| Ledger | `#/ledger` | all | Hash-linked entries, filter, animated chain verification (F2, F3) |
| Admin audit | `#/admin` | admin | Metrics, verification, **tamper demo** (edit/delete → verify fails → restore) (H1) |
| Match queue | `#/admin/queue` | admin | Manual matching with ranked suggestions (D1) |
| Disputes | `#/admin/disputes` | admin | Resolve disputes; outcome appended to the ledger (G1) |

## Project structure

```
src/
  main.tsx              entry point
  App.tsx               hash router + role guards
  types.ts              domain types (match the architecture modules M1–M8)
  style.css             all styles
  data/seed.ts          constants, the catalog (filled from GET /courses) and the demo account list
  lib/api.ts            HTTP client + mapping from API rows to UI types
  lib/store.tsx         app state and actions, each backed by the API
  lib/time.ts           campus time (America/Los_Angeles) ↔ the UI's day/hour model
  lib/ledger.ts         display helpers; hashing and verification run on the server
  lib/matching.ts       turns the server's score breakdown into match cards
  lib/intake.ts         POST /intake plus local day/time/format hints
  lib/format.ts         time/percent/topic-label helpers
  components/           Layout (nav/footer), AvailabilityGrid, TutorCard, LedgerBlock, ui primitives
  pages/                one file per screen
```

## Backend wiring

`src/lib/api.ts` makes every request and maps the API's rows onto the types in `src/types.ts`. `src/lib/store.tsx` exposes one action per user step; each calls the API and then reloads what the signed-in user can see. The auth token is kept in `localStorage`.

| UI action | Endpoint |
|---|---|
| `signIn` / `signInDemo` | `POST /auth/login`, then `GET /me`, `GET /me/availability` |
| `updateUser` | `PATCH /me`, `PUT /me/courses`, `PUT /me/availability` |
| intake (`lib/intake.ts`) | `POST /intake` (course, topics, urgency; day/time/format are read locally) |
| `submitRequest` | `POST /requests` (cancels the earlier open request when the student edits it) |
| ranking (Matches page) | `GET /requests/:id/matches` |
| `requestSession` | `POST /bookings` |
| `respond` | `POST /bookings/:id/accept` · `/decline` |
| `confirmTime` | `POST /bookings/:id/confirm` |
| `cancel` | `POST /bookings/:id/cancel` (+ `POST /requests/:id/cancel` when the student withdraws) |
| `confirmSession` | `POST /bookings/:id/attest` |
| `submitReview` | `POST /bookings/:id/review` |
| `writeSummary` | `POST /bookings/:id/summary` |
| `fileDispute` / `resolveDispute` | `POST /disputes` · `POST /disputes/:id/resolve` |
| `assignTutor` | `POST /admin/assign` |
| `verify` | `GET /ledger/verify` |
| `tamper` / `restoreLedger` | `POST /admin/tamper` · `POST /admin/tamper/restore` (demo mode only) |

How the server's lifecycle shows in the UI: `requested` → "Awaiting tutor", `accepted` → "Confirm the time" (the student confirms), `scheduled` → "Scheduled", `scheduled` with one attestation → "Needs confirmation", `completed` → "Attested". An open help request with no booking shows as "Waiting for a match" and is what the admin match queue lists.

Two small additions were made to the API for the UI:

- `GET /tutors` (public): every tutor with courses, availability and reputation. Used by the landing page, tutor profiles, booking slots and the admin assign list.
- `GET /bookings` rows now also carry `request_description`, `request_modality` and `tutor_modality`, so a tutor can see what the student asked for.

## Notes

- All demo names and reviews are fictional (created by `server/src/db/seed.ts`).
- Without `ANTHROPIC_API_KEY` the API's intake and summaries use keyword rules, so a demo never depends on a live model call.
- Screenshots are in `screenshots/`.

## Backend

The API lives in `server/` (Express + TypeScript + PostgreSQL). See `server/README.md` for the API reference, the score and ledger math, and the demo accounts.
