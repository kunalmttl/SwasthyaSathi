# Project State: SwasthyaSathi

**Last Updated:** 2026-12-07

## Current Status
**Live & Operational.** SwasthyaSathi is deployed on Vercel (`https://swasthyasathi-rho.vercel.app`), connected to Supabase PostgreSQL (`mxwbrxlmrmyhmqjfhwbw`, `ap-south-1`), integrated with Google Gemini (`gemini-3.5-flash-lite`), and receiving/responding to live WhatsApp messages via Meta Cloud API (`v23.0`).

### Implemented & Verified Features
1. **WhatsApp Cloud API Integration (`index.js`, `onboarding.js`)**:
   - Webhook handshake (`GET /webhook`) and event ingestion (`POST /webhook`) with message deduplication (`isDuplicateMessage`) and optional `X-Hub-Signature-256` verification (`verifyMetaSignature`).
   - Test Phone Number ID `1562668046926974` (`+1 555-633-0732`) registered (`CONNECTED` / `CLOUD_API`) and WABA `2940049546381465` subscribed to App `1738430466720959`.
2. **Multilingual Onboarding FSM (`onboarding.js`)**:
   - 9-language static prompt dictionary (`en`, `hi`, `bn`, `te`, `ta`, `gu`, `mr`, `pa`, `ur`) and 22-language selector pagination.
   - All reply button titles verified within Meta's 20-character limit and list section titles capped at 24 characters.
   - Supports direct captioned image messages as well as two-step image + symptom text flows, and fixes the `"Ask a Question"` (`ask_question`) fast-path language default.
3. **Unified NLU, Clinical Vision AI & Dual Text + Voice Pipeline (`nlu.js`, `services.js`, `public-health.js`, `chat.js`)**:
   - Unified Gemini NLU classifier (`classifyMessageIntent()` / `parseNluResponse()`) routes both WhatsApp voice notes and onboarded text/image queries across 7 intents (`medical_query`, `vaccination_session`, `vaccination_schedule`, `nearby_hospitals`, `emergency`, `greeting`, `unknown`).
   - Routes clinical queries to **Google Gemini (`gemini-3.5-flash-lite`)** via `getGeminiAnalysis()` using structured triage prompts and Base64 `inlineData` image analysis (`parseDataUri()`).
   - Delivers answers **both** as localized text in the user's Supabase `users.native_language` (or detected spoken language before onboarding) **and** as a concise Ogg Opus voice note (`buildSpokenSummary()` + `sendVoice()`).
   - Handles interactive alert list replies (`vaccine_center_*`, `outbreak_alert_*`), post-onboarding location updates, 4000-char WhatsApp message chunking, and `reset profile` deletion.
4. **Resilient Translation, Geocoding & Nearby Hospital Lookup (`services.js`)**:
   - `translateText()`: Google Translate with `mni` → `mni-Mtei` mapping, bounded in-memory cache, Gemini fallback, and chunked MyMemory REST fallback (`splitTextForMyMemory()`).
   - `getAddressFromCoords()`: OpenCage primary with automatic OpenStreetMap Nominatim fallback (`parseNominatimResult()`).
   - `findNearbyHospitals()`: Geocodes user pincode/area or uses saved DB coordinates to return top nearby hospitals ranked by Haversine distance (`haversineKm()`) with Google Maps links.
5. **Database Layer (`db.js`, `schema.sql`)**:
   - Provisioned `users`, `chat_history`, and `public_outbreaks` in Supabase with partial indexes and Row Level Security (`anon`/`authenticated` revoked; backend operates via `sb_secret_...` / `service_role`).
   - Enforces `user.consent !== false` before storing `chat_history` or passing user profile metadata to Gemini.
6. **Voice-First Public-Health Pilot (`public-health.js`, `speech.js`, `worker.html`, `migrations/001_public_health.sql`)**:
   - Applied migration `001_public_health` to live Supabase (`health_notices` with `revise_health_notice` trigger, `health_notice_deliveries`, and `users.health_alerts_opt_in` / `users.health_last_inbound_at`).
   - Added `/health-worker` UI and bearer-protected `POST /api/health-notices` for publishing and rescheduling local vaccination sessions and district outbreak notices (`201` create / `200` revision increment verified live on Vercel).
   - Verified `gemini-3.1-flash-tts-preview` live PCM speech synthesis + `pcmToOpus` Ogg Opus encoding + `gemini-3.5-flash-lite` audio classification.
   - Configured `HEALTH_WORKER_KEY`, `WHATSAPP_APP_SECRET`, and `GEMINI_TTS_MODEL` in `.env` and Vercel production, plus `vercel.json` `includeFiles` & `maxDuration: 60` for FFmpeg bundling.
7. **Observability, Policies & Testing (`index.js`, `scripts/verify.js`, `tests/*.test.js`)**:
   - `GET /health` endpoint checks required env readiness and live DB connectivity (`200 OK` on production).
   - `GET /privacy` and `GET /terms` serve Meta-compatible HTML with OpenGraph metadata.
   - `npm test` runs **28** automated unit, NLU, hospital lookup, Ogg Opus, pilot, and endpoint tests via `node --test`.
   - `npm run verify` validates every live external integration end-to-end.

### Core Components Status
- **index.js**: Express server, webhook handler, signature check, `/health`, `/privacy`, `/terms`, cron endpoints, Vercel export ✓
- **nlu.js**: Unified Gemini NLU intent classifier & slot parser (`medical_query`, `vaccination_session`, `vaccination_schedule`, `nearby_hospitals`, `emergency`, `greeting`, `unknown`) ✓
- **onboarding.js**: Multilingual FSM, interactive buttons/lists, WhatsApp length guards ✓
- **chat.js**: Post-onboarding text/image/location/list-reply pipeline routed through unified NLU & dual text/voice output ✓
- **services.js**: Gemini (`gemini-3.5-flash-lite`) analysis, translation fallbacks, Nominatim geocoding & hospital search (`findNearbyHospitals`), WhatsApp media download ✓
- **db.js** & **schema.sql**: Supabase client, health check, CRUD helpers, RLS + partial indexes ✓
- **outbreak.js** & **vaccination.js**: CLI-safe + serverless-callable alert dispatchers ✓
- **public-health.js**, **speech.js**, **worker.html**: Unified intent execution (`executeIntentPipeline`), Ogg Opus synthesis, opt-in commands & local notice publishing ✓
- **tests/app.test.js**, **tests/nlu.test.js**, **tests/public-health.test.js** & **scripts/verify.js**: 28 passing tests & live API verifier ✓

### Remaining Action / Candidate New Features
1. **Handset Voice & Alert Rehearsal**: Test a live Odia WhatsApp voice note and `alerts <pincode>` / `alerts on` delivery on a physical device (`WHATSAPP_APP_SECRET` and `HEALTH_WORKER_KEY` are now live on Vercel).
2. **TextBee SMS Fallback/Alerts**: `TEXTBEE_API` and `DEVICE_ID` (`motorola moto g31`) are verified online in `.env` and ready to wire for SMS notifications or offline fallback.
3. **Tech Debt Cleanup**: Remove unused packages (`@google-cloud/translate`, `google-input-tool`, deprecated `crypto` npm package) and unused `supabaseClient.js`.
4. **Production WhatsApp Number**: Upgrade from Meta's `+1 (555) 633-0732` test number to a dedicated verified business phone number for unrestricted public access.
