# SwasthyaSathi - AI-Driven Public Health Chatbot

## Overview
SwasthyaSathi is a multilingual, AI-powered WhatsApp public health assistant built to expand healthcare access across rural India. Originally built for Smart India Hackathon 2025 by Team Null & Void Inc., the service runs on Express.js (`index.js`) deployed to Vercel Serverless (`https://swasthyasathi-rho.vercel.app`) and is backed by Supabase PostgreSQL (`ap-south-1`), Meta WhatsApp Cloud API (`v23.0`), LangGraph (`@langchain/langgraph`), and Google Gemini (`gemini-3.5-flash-lite` + `gemini-3.1-flash-tts-preview`).

---

## Key Features & Recent Updates

### 1. ASHA Worker Portal & WhatsApp Handoff (`asha.js`, `asha.html`, `asha-client.js`, `migrations/002_asha_portal.sql`)
- **Resident Consent & Seamless Bot Pause**: Residents can request a local ASHA worker by sending `ASHA` / `ଆଶା`, choosing **Talk to ASHA Worker** (`menu_asha`) from the Main Menu, or asking naturally in text/voice. Replying `ASHA YES` / `ଆଶା ହଁ` queues the case if the resident has a valid 6-digit pincode covered by an enabled ASHA worker. While a case is `waiting` or `active`, the AI bot pauses and forwards messages straight to the ASHA inbox.
- **Missing-Location Recovery**: If a resident requests ASHA help without a saved pincode, the bot sets `onboarding_step = 'settings_location'` and prompts for a 6-digit pincode or WhatsApp GPS location so they can save their area and retry immediately.
- **Multimodal Handoff & Clean Exit**: Residents can send text, voice notes (`audio`), photos (`image`), documents (`application`), and GPS location shares (`location`, formatted with a Google Maps link) into the case thread. Repeat `ASHA` / `ASHA YES` sends receive a clear status confirmation (`already_waiting` / `already_active`). Residents can send `BOT` / `ବଟ୍` anytime to close the case and return to the AI assistant, or `RESET PROFILE` (or Settings → Reset Profile) to permanently erase their user profile, cases, and messages (`ON DELETE CASCADE`).
- **Mobile-Friendly Bilingual Worker Inbox (`/asha`)**:
  - English and Odia (`ଓଡ଼ିଆ`) UI served with strict security headers (`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`).
  - Authenticated with Supabase Auth email/password (`GET /asha/config` exposes only validated `sb_publishable_...` or `anon` keys) and authorized against `public.asha_workers` (`enabled = true`, pincode-scoped). Automatically renews expiring Supabase JWTs via `refresh_token`.
  - Polls every 5 seconds while visible and immediately on tab focus (`visibilitychange`), with queued post-action refreshes, live tab counts (`Waiting`, `My cases`, `Resolved`), and incremental DOM message updates so playing voice notes and opened attachments are not interrupted by new incoming messages.
  - Enforces atomic single-owner case claiming (`asha_action` + partial unique index `asha_one_open_case`), cross-pincode isolation, idempotent `request_id` / `wamid` deduplication, on-demand Meta media proxy (`/asha/api/cases/:id/media/:message` with no permanent media storage), free 24-hour WhatsApp service-window enforcement with a 5-minute safety margin, delivery status tracking (`accepted`, `unconfirmed`, `skipped`), and structured resolution outcomes (`Guidance shared`, `Home visit planned`, `Referred to ANM / CHO`, `Referred to PHC`).
- **Fail-Closed Webhook Security**: When `ASHA_PORTAL_ENABLED=true`, `POST /webhook` strictly requires `WHATSAPP_APP_SECRET` and verifies `X-Hub-Signature-256` before routing messages.

### 2. Hybrid NLU & LangGraph Zero-Dead-End Workflow (`nlu.js`, `workflow.js`, `whatsapp.js`, `chat.js`, `speech.js`)
- **Two-Stage Hybrid NLU (`nlu.js`)**: Combines `<1ms` deterministic rules and slot extraction (`extractPincode`, `extractRequestedLanguage`) with a confidence-gated multimodal Gemini classifier and heuristic offline fallback across 10 intents: `medical_query`, `prescription_analysis`, `nearby_hospitals`, `vaccination_session`, `vaccination_schedule`, `emergency`, `onboarding_settings`, `asha_handoff`, `greeting`, and `unknown`.
- **LangGraph `StateGraph` Pipeline (`workflow.js`)**: Guarantees every branch resolves cleanly with no dead ends:
  - Dedicated vision prescription/lab-report analysis (`getPrescriptionAnalysis`) or photo prompt (`awaiting_prescription`).
  - Nominatim hospital search ranked by Haversine distance (`findNearbyHospitals`) with automatic GPS location follow-up (`awaiting_hospital_location`).
  - Local `health_notices` vaccination session lookup with CoWIN `v5` fallback and national immunization schedule links.
  - Interactive Main Menu (`MAIN_MENU_ROWS`, including `menu_asha`) and Settings Menu (`SETTINGS_MENU_ROWS`) with instant 23-language switching (`change language to Hindi`), location updates, alert toggles, onboarding restart, and profile deletion.
  - Dual localized text + synthesized Ogg Opus voice note replies (`gemini-3.1-flash-tts-preview` + `@ffmpeg-installer/ffmpeg`).

### 3. Local Health Worker Notices & Targeted Alerts (`worker.html`, `public-health.js`, `migrations/001_public_health.sql`)
- Authenticated `/health-worker` publisher UI and `POST /api/health-notices` API (`HEALTH_WORKER_KEY` bearer token) for creating/rescheduling local vaccination sessions (`pincode`) and district outbreak advisories (`district`, `state`, `source_url`) with automatic revision tracking (`revise_health_notice` trigger).
- Residents opt in via `alerts <6-digit-pincode>`, `alerts on`, or `alerts off`, with free 24-hour service-window delivery (or optional approved templates) via `/api/cron/outbreaks`, `/api/cron/vaccinations`, and CLI scripts (`npm run alerts:outbreak`, `npm run alerts:vaccination`).

### 4. Core Bot, Privacy & Reliability (`onboarding.js`, `services.js`, `db.js`, `index.js`)
- **Multilingual Onboarding FSM**: Interactive onboarding in 9 full static prompt languages (`en`, `hi`, `bn`, `te`, `ta`, `gu`, `mr`, `pa`, `ur`) and a 22-language selector list, with safety/settings/ASHA escape hatches mid-onboarding.
- **Resilient Translation & Geocoding**: Google Translate primary with in-memory caching, `mni` → `mni-Mtei` mapping, Gemini translation fallback, and chunked MyMemory REST fallback; OpenCage reverse geocoding with automatic OpenStreetMap Nominatim fallback.
- **Database Security**: RLS enabled on all `public` tables (`users`, `chat_history`, `public_outbreaks`, `health_notices`, `health_notice_deliveries`, `asha_workers`, `asha_cases`, `asha_messages`) with `anon` and `authenticated` revoked and backend access scoped to `service_role`.

---

## Tech Stack
- **Runtime & Framework**: Node.js (v22 ESM), Express.js (`^5.1.0`)
- **Hosting & Bundling**: Vercel Serverless (`https://swasthyasathi-rho.vercel.app`, `vercel.json` bundles `worker.html`, `asha.html`, `asha-client.js`, and `@ffmpeg-installer/**`) + Vercel Cron Jobs
- **Database & Auth**: Supabase PostgreSQL (`mxwbrxlmrmyhmqjfhwbw`, `ap-south-1`) + Supabase Auth (for ASHA workers)
- **AI, Speech & Workflows**: `@langchain/langgraph` (`^1.7.7`), Google Gemini (`gemini-3.5-flash-lite` & `gemini-3.1-flash-tts-preview`), `@ffmpeg-installer/ffmpeg`
- **Messaging & Data APIs**: Meta WhatsApp Business Cloud API (`v23.0`), OpenCage + OpenStreetMap Nominatim, Google Translate / MyMemory, CoWIN `v5`, TextBee SMS gateway
- **Testing**: `node --test` + `@electric-sql/pglite` embedded PostgreSQL (`41` passing tests across `5` test files)

---

## Directory Structure
```
SwasthyaSathi/
├── index.js                   # Express server, webhooks, /health, /privacy, /terms, /health-worker & cron routes
├── asha.js                    # ASHA WhatsApp handoff router & authenticated /asha portal APIs
├── asha.html                  # Mobile-friendly English/Odia ASHA inbox UI (/asha)
├── asha-client.js             # ASHA inbox browser module (JWT refresh, 5s poll, incremental thread & media)
├── nlu.js                     # Hybrid two-stage NLU (deterministic rules + Gemini multimodal + heuristic fallback)
├── workflow.js                # @langchain/langgraph StateGraph zero-dead-end intent execution pipeline
├── whatsapp.js                # WhatsApp Cloud API senders, translations, Main Menu & Settings Menu
├── onboarding.js              # Multilingual registration state machine with urgent/settings/ASHA escape hatches
├── chat.js                    # Post-onboarding query, interactive menu, location follow-up & image handler
├── public-health.js           # Pilot voice webhook adapter, notice API logic & opt-in alert dispatching
├── speech.js                  # PCM-to-Ogg-Opus converter & Gemini TTS voice uploader
├── services.js                # Gemini clinical & prescription AI, translation fallbacks, geocoding & hospital search
├── db.js                      # Supabase client management, health check & user/chat CRUD helpers
├── worker.html                # Authenticated local health worker notice publisher UI (/health-worker)
├── outbreak.js                # Legacy outbreak data fetch & alert broadcaster
├── vaccination.js             # Legacy CoWIN v5 vaccination drive alert broadcaster
├── schema.sql                 # Base PostgreSQL schema (users, chat_history, public_outbreaks) with RLS & indexes
├── migrations/
│   ├── 001_public_health.sql  # Pilot tables (health_notices, health_notice_deliveries) & opt-in columns
│   └── 002_asha_portal.sql    # ASHA tables (asha_workers, asha_cases, asha_messages), RLS & transactional RPCs
├── ASHA_PORTAL.md             # ASHA worker portal setup & handset rehearsal guide
├── PUBLIC_HEALTH_PILOT.md     # Pilot setup, pricing & verification guide
├── vercel.json                # Vercel Express bundling, includeFiles & daily cron configuration
├── .env.example               # Documented environment variable template
├── scripts/
│   └── verify.js              # Live API, DB & ASHA portal integration verifier (`npm run verify`)
├── tests/
│   ├── app.test.js            # Core unit, translations, services & HTTP endpoint tests
│   ├── asha.test.js           # ASHA PGlite Postgres/RLS, portal API, media proxy & signed webhook tests
│   ├── nlu.test.js            # Hybrid NLU, hospital lookup & dual text/voice pipeline tests
│   ├── public-health.test.js  # Pilot voice, scheduling, opt-in & Ogg Opus tests
│   └── workflow.test.js       # LangGraph StateGraph routing, settings, prescription & recovery menu tests
├── package.json               # ESM module config, scripts & dependencies
└── .gitignore                 # Excludes .env, keys.txt, .vercel, node_modules, rasa caches
```

---

## How to Use

### For Residents (on WhatsApp)
1. **Start or Ask Directly**: Send `Hi` / `Namaste` for the interactive onboarding & Main Menu, or ask a health question, send a prescription/report photo, or send a voice note in your preferred Indian language right away.
2. **Main Menu & Settings**: Send `menu` or `settings` (or tap **Settings & Language**) to switch among 23 languages (`change language to Odia`), update GPS location/pincode, toggle alerts, edit your profile, or erase stored data (`RESET PROFILE`).
3. **Health Alerts**: Send `alerts 751001` (your 6-digit pincode) or share GPS + `alerts on` to subscribe to local vaccination sessions and district outbreak advisories; send `alerts off` to stop.
4. **Talk to a Local ASHA Worker**:
   - Send `ASHA` / `ଆଶା` (or select **Talk to ASHA Worker** in the Main Menu).
   - If prompted for a missing pincode, share your WhatsApp location or reply with your 6-digit pincode, then send `ASHA` again.
   - Reply `ASHA YES` / `ଆଶା ହଁ` to consent to sharing new messages and your pincode.
   - While queued or connected, send text, voice notes, photos, PDFs, or location pins—the AI bot stays silent so only the ASHA worker responds.
   - Reply `BOT` / `ବଟ୍` anytime to leave the ASHA case and return to the AI assistant.

### For ASHA Workers (`/asha`)
1. Open `https://swasthyasathi-rho.vercel.app/asha` (or `http://localhost:5000/asha` locally) on a phone or browser.
2. Sign in with your provisioned Supabase Auth worker email and password; use the header button (`ଓଡ଼ିଆ` / `English`) to switch UI language anytime.
3. Open **Waiting** to see unassigned requests in your assigned pincodes (`<pincode> · #<short-id>`).
4. Tap a case and click **Claim case** to assign it exclusively to yourself and load the resident's messages.
5. Click **Open attachment** to stream incoming voice notes, photos, or PDFs on demand.
6. Type and send replies under **Reply on WhatsApp** (available while the resident's 24-hour free service window is active with a 5-minute margin).
7. Choose a resolution outcome (`Guidance shared`, `Home visit planned`, `Referred to ANM / CHO`, or `Referred to PHC`) and click **Resolve case** to close the case and notify the resident.

### For Local Health Workers (`/health-worker`)
1. Open `/health-worker` and enter the shared `HEALTH_WORKER_KEY`.
2. Publish a **Vaccination session** (`pincode`, `district`, `state`, `date`, `venue`) or **District outbreak notice** (`district`, `state`, `date`, `action`, `source_url`), or enter an existing Notice ID to reschedule/update and increment its revision.

### For Administrators & Developers (Setup & Provisioning)
1. **Install & Configure Env**:
   ```bash
   npm install
   cp .env.example .env
   ```
   Populate required variables in `.env` (and Vercel Production):
   - Core bot: `VERIFY_TOKEN`, `WHATSAPP_TOKEN`, `PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`
   - Health worker & cron: `HEALTH_WORKER_KEY`, `CRON_SECRET`
   - ASHA portal: `ASHA_PORTAL_ENABLED=true`, `ASHA_SUPABASE_PUBLIC_KEY` (Supabase publishable `sb_publishable_...` or `anon` key—never a secret/service-role key)
2. **Apply Database Migrations in Order**:
   - `schema.sql`
   - `migrations/001_public_health.sql`
   - `migrations/002_asha_portal.sql`
3. **Provision ASHA Worker Accounts**:
   - Create an email/password account in Supabase Authentication for each worker.
   - Insert the worker's pincode mapping in SQL:
     ```sql
     INSERT INTO public.asha_workers (id, display_name, pincodes)
     VALUES ('<auth-user-uuid>', 'Worker Name', ARRAY['751001']);
     ```
4. **Run Tests, Verify & Deploy**:
   ```bash
   npm test          # Runs all 41 unit, PGlite Postgres/RLS, LangGraph & HTTP tests
   npm run verify    # Checks live Supabase tables, Meta WhatsApp, Gemini, ASHA portal & geocoding
   npm run dev       # Local server with watch mode on port 5000
   vercel deploy --prod
   ```
   See [ASHA_PORTAL.md](ASHA_PORTAL.md) and [PUBLIC_HEALTH_PILOT.md](PUBLIC_HEALTH_PILOT.md) for handset rehearsal steps.

---

## Current Status
Live and verified in production on Vercel (`https://swasthyasathi-rho.vercel.app`) with Supabase (`mxwbrxlmrmyhmqjfhwbw`, migrations `001_public_health` and `002_asha_portal` applied), Meta WhatsApp Cloud API (`1562668046926974` connected), Google Gemini (`gemini-3.5-flash-lite` + `gemini-3.1-flash-tts-preview`), and the ASHA worker portal (`/asha`) enabled, provisioned, and verified via `/health`, `/asha/config`, Supabase Auth login, `/asha/api/cases`, signed `/webhook`, `npm test` (41/41 passing), and `npm run verify`.
