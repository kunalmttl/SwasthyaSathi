# Project State: SwasthyaSathi

**Last Updated:** 2026-12-09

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
3. **Hybrid Multi-Stage NLU & LangGraph Zero-Dead-End Workflow (`nlu.js`, `workflow.js`, `whatsapp.js`, `services.js`, `chat.js`, `onboarding.js`)**:
   - Hybrid two-stage NLU (`classifyDeterministicRules()`, `classifyMessageIntent()`, `classifyHeuristicFallback()`) classifies text, voice audio, and image messages across 10 intents (`medical_query`, `prescription_analysis`, `nearby_hospitals`, `vaccination_session`, `vaccination_schedule`, `emergency`, `onboarding_settings`, `asha_handoff`, `greeting`, `unknown`).
   - Compiled `@langchain/langgraph` `StateGraph` (`workflow.js`) maps every intent cleanly with zero dead ends: clinical symptom AI (`getGeminiAnalysis()`), dedicated prescription/report photo analysis (`getPrescriptionAnalysis()` with follow-up `awaiting_prescription` image capture), Nominatim hospital lookup (with automatic `awaiting_hospital_location` GPS follow-up), CoWIN/local vaccination sessions, interactive Settings & Main Menus (`sendSettingsMenu()`, `sendMainMenu()`, instant language switching across 23 languages), and guided recovery (`fallbackRecoveryNode`).
   - Delivers answers **both** as localized text in `users.native_language` (or detected spoken language before onboarding) **and** as a concise Ogg Opus voice note (`buildSpokenSummary()` + `sendVoice()`).
   - Handles interactive menu/settings/alert list replies (`menu_*`, `settings_*`, `vaccine_center_*`, `outbreak_alert_*`), mid-onboarding safety/settings escape hatches, post-onboarding location updates, 4000-char WhatsApp message chunking, and `reset profile` deletion.
4. **Resilient Translation, Geocoding & Nearby Hospital Lookup (`services.js`)**:
   - `translateText()`: Google Translate with `mni` → `mni-Mtei` mapping, bounded in-memory cache, Gemini fallback, and chunked MyMemory REST fallback (`splitTextForMyMemory()`).
   - `getAddressFromCoords()`: OpenCage primary with automatic OpenStreetMap Nominatim fallback (`parseNominatimResult()`).
   - `findNearbyHospitals()`: Geocodes user pincode/area or uses saved DB coordinates to return top nearby hospitals ranked by Haversine distance (`haversineKm()`) with Google Maps links.
5. **Database Layer (`db.js`, `schema.sql`)**:
   - Provisioned `users`, `chat_history`, and `public_outbreaks` in Supabase with partial indexes and Row Level Security (`anon`/`authenticated` revoked; backend operates via `sb_secret_...` / `service_role`).
   - Enforces `user.consent !== false` before storing `chat_history` or passing user profile metadata to Gemini.
6. **Voice-First Public-Health Pilot & ASHA Worker Portal (`public-health.js`, `speech.js`, `worker.html`, `asha.js`, `asha.html`, `asha-client.js`, `migrations/001_public_health.sql`, `migrations/002_asha_portal.sql`)**:
   - Applied migrations `001_public_health` and `002_asha_portal` to live Supabase (`health_notices`, `health_notice_deliveries`, `asha_workers`, `asha_cases`, `asha_messages`, `asha_inbound`, `asha_action`).
   - Added `/health-worker` UI and bearer-protected `POST /api/health-notices` for publishing and rescheduling local vaccination sessions and district outbreak notices (`201` create / `200` revision increment verified live on Vercel).
   - Added bilingual English/Odia `/asha` worker inbox backed by Supabase Auth, pincode-scoped single-owner claiming, on-demand Meta media streaming, free 24h service window enforcement, and `ASHA` / `ASHA YES` / `BOT` / `RESET PROFILE` WhatsApp routing (live endpoints, Supabase Auth login, and signed webhook checks verified on Vercel).
   - Verified `gemini-3.1-flash-tts-preview` live PCM speech synthesis + `pcmToOpus` Ogg Opus encoding + `gemini-3.5-flash-lite` audio classification.
   - Configured `HEALTH_WORKER_KEY`, `WHATSAPP_APP_SECRET`, `GEMINI_TTS_MODEL`, `ASHA_PORTAL_ENABLED`, and `ASHA_SUPABASE_PUBLIC_KEY` in `.env` and Vercel production, plus `vercel.json` `includeFiles` & `maxDuration: 60` for FFmpeg and ASHA UI bundling.
7. **Observability, Policies & Testing (`index.js`, `scripts/verify.js`, `tests/*.test.js`)**:
   - `GET /health` endpoint checks required env readiness (including `ASHA_PORTAL_ENABLED` and `ASHA_SUPABASE_PUBLIC_KEY`) and live DB connectivity (`200 OK` on production).
   - `GET /privacy` and `GET /terms` serve Meta-compatible HTML with OpenGraph metadata.
   - `npm test` runs **41** automated unit, NLU, LangGraph workflow, ASHA PGlite/HTTP/webhook, hospital lookup, Ogg Opus, pilot, and endpoint tests via `node --test`.
   - `npm run verify` validates every live external integration end-to-end.

### Core Components Status
- **index.js**: Express server, webhook handler, signature check, `/health`, `/privacy`, `/terms`, cron endpoints, Vercel export ✓
- **nlu.js**: Hybrid two-stage NLU (deterministic rules + Gemini multimodal classifier + heuristic fallback) across 10 intents ✓
- **workflow.js**: Compiled `@langchain/langgraph` `StateGraph` zero-dead-end pipeline across clinical, prescription, hospital, vaccine, ASHA, settings & recovery nodes ✓
- **whatsapp.js** & **onboarding.js**: Multilingual FSM, interactive Main/Settings menus, language switcher, and pre-/mid-onboarding escape hatches ✓
- **chat.js**: Post-onboarding query, interactive menu, location follow-up & prescription image pipeline ✓
- **services.js**: Gemini clinical & prescription (`getPrescriptionAnalysis()`) AI, translation fallbacks, Nominatim geocoding & hospital search, WhatsApp media download ✓
- **db.js** & **schema.sql**: Supabase client, health check, CRUD helpers, RLS + partial indexes ✓
- **outbreak.js** & **vaccination.js**: CLI-safe + serverless-callable alert dispatchers ✓
- **public-health.js**, **speech.js**, **worker.html** & **asha.js**: Pilot adapter, Ogg Opus synthesis (`sendVoice()`), opt-in commands, local notice publishing & ASHA portal ✓
- **tests/*.test.js** & **scripts/verify.js**: 41 passing tests across 5 test suites & live API verifier ✓

### Remaining Action / Candidate New Features
1. **Handset Voice & Alert Rehearsal**: Test a live Odia WhatsApp voice note and `alerts <pincode>` / `alerts on` delivery on a physical device (`WHATSAPP_APP_SECRET` and `HEALTH_WORKER_KEY` are now live on Vercel).
2. **TextBee SMS Fallback/Alerts**: `TEXTBEE_API` and `DEVICE_ID` (`motorola moto g31`) are verified online in `.env` and ready to wire for SMS notifications or offline fallback.
3. **Tech Debt Cleanup**: Remove unused packages (`@google-cloud/translate`, `google-input-tool`, deprecated `crypto` npm package) and unused `supabaseClient.js`.
4. **Production WhatsApp Number**: Upgrade from Meta's `+1 (555) 633-0732` test number to a dedicated verified business phone number for unrestricted public access.
