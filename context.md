# SwasthyaSathi - AI-Driven Public Health Chatbot

## Overview
SwasthyaSathi is an AI-powered WhatsApp chatbot designed to democratize healthcare access across rural India. Originally built for Smart India Hackathon 2025 by Team Null & Void Inc., the backend is deployed live on Vercel and backed by Supabase PostgreSQL, Meta WhatsApp Cloud API (`v23.0`), and Google Gemini (`gemini-3.5-flash-lite`).

## Key Features
- **Multilingual Onboarding FSM**: Interactive registration across 9 full prompt languages (`en`, `hi`, `bn`, `te`, `ta`, `gu`, `mr`, `pa`, `ur`) and a 22-language selector list (`onboarding.js`).
- **Multimodal Medical & Vision AI**: Uses Google Gemini (`gemini-3.5-flash-lite`) with Base64 `inlineData` image ingestion (captioned or follow-up text descriptions) and profile/consent-aware structured triage (`services.js`, `chat.js`).
- **Resilient Translation Pipeline**: Google Translate primary (`@vitalets/google-translate-api`) with in-memory caching, `mni` → `mni-Mtei` mapping, Gemini translation fallback, and chunked MyMemory REST fallback.
- **Unified NLU Intent & Dual Text + Voice Pipeline (`nlu.js`, `public-health.js`, `chat.js`, `speech.js`)**: Classifies both WhatsApp voice notes and text queries into 7 intents (`medical_query`, `vaccination_session`, `vaccination_schedule`, `nearby_hospitals`, `emergency`, `greeting`, `unknown`), routes clinical queries to Gemini (`getGeminiAnalysis`), looks up local/CoWIN vaccination sessions and nearby hospitals (`findNearbyHospitals`), and replies with **both** translated text in the user's database `native_language` (or detected language before onboarding) **and** a synthesized Ogg Opus voice note (`gemini-3.1-flash-tts-preview` + `pcmToOpus`).
- **Smart Geocoding & Nearby Hospital Locator (`services.js`)**: Converts WhatsApp location shares into pincode/district/state using OpenCage with automatic OpenStreetMap Nominatim fallback, and searches nearby hospitals/clinics ranked by Haversine distance (`findNearbyHospitals`) with Google Maps links.
- **Local Health Worker Portal & Targeted Alerts (`worker.html`, `public-health.js`, `migrations/001_public_health.sql`)**: Authenticated `/health-worker` & `/api/health-notices` routes to publish/reschedule local vaccination sessions (`pincode`) and district outbreak advisories (`district`, `state`, `source_url`), dispatched to opted-in users via `/api/cron/*` or CLI within Meta's free 24h window (or approved templates).
- **Privacy & Consent Controls**: Row Level Security (RLS) on all Supabase tables, consent-gated chat history logging, and WhatsApp `reset profile` self-erasure.
- **Webhook Security & Observability**: `GET /health` live status check, `/privacy` and `/terms` policy pages, message ID deduplication, and optional `X-Hub-Signature-256` HMAC verification.

## Tech Stack
- **Runtime & Framework**: Node.js (v22 ESM), Express.js (`^5.1.0`)
- **Hosting & Scheduling**: Vercel Serverless (`https://swasthyasathi-rho.vercel.app`) + Vercel Cron Jobs (`vercel.json`)
- **Database**: Supabase PostgreSQL (`ap-south-1`, `schema.sql` with RLS and partial indexes)
- **AI, Speech & Multimodal Vision**: Google Gemini REST API (`gemini-3.5-flash-lite` for triage/audio recognition; `gemini-3.1-flash-tts-preview` for speech) + `@ffmpeg-installer/ffmpeg` (Ogg Opus encoding)
- **Translation**: `@vitalets/google-translate-api` + Gemini fallback + MyMemory REST fallback
- **Geocoding**: OpenCage API + OpenStreetMap Nominatim fallback
- **Messaging & Health APIs**: Meta WhatsApp Business Cloud API (`v23.0`), CoWIN `v5` API, TextBee SMS gateway (configured in `.env`, ready for feature integration)

## Directory Structure
```
SwasthyaSathi/
├── index.js               # Express server entry point, webhooks, health, policy & cron routes
├── nlu.js                 # Unified Gemini NLU intent classifier & slot extractor (text & audio)
├── onboarding.js          # Multilingual registration state machine & WhatsApp interactive UI helpers
├── chat.js                # Post-onboarding message, image, location & alert list reply handler
├── services.js            # Gemini AI, translation fallbacks, geocoding, hospital search & media download
├── db.js                  # Supabase client management, health check & user/chat CRUD helpers
├── public-health.js       # Unified intent execution pipeline, voice replies, notice validation & alerts
├── speech.js              # PCM-to-Ogg-Opus converter using @ffmpeg-installer/ffmpeg
├── worker.html            # Authenticated local health worker notice publisher UI (/health-worker)
├── outbreak.js            # Legacy outbreak data fetch & alert broadcaster
├── vaccination.js         # Legacy CoWIN v5 vaccination drive alert broadcaster
├── schema.sql             # Base PostgreSQL schema with partial indexes and RLS policies
├── migrations/
│   └── 001_public_health.sql # Pilot tables (health_notices, health_notice_deliveries) & opt-in columns
├── PUBLIC_HEALTH_PILOT.md # Pilot setup, pricing & verification guide
├── vercel.json            # Vercel Express bundling, ffmpeg includeFiles & daily cron configuration
├── .env.example           # Documented environment variable template
├── scripts/
│   └── verify.js          # Live integration diagnostic runner (npm run verify)
├── tests/
│   ├── app.test.js        # Core unit & HTTP endpoint tests (npm test)
│   ├── nlu.test.js        # Unified NLU, hospital lookup & dual text/voice pipeline tests
│   └── public-health.test.js # Pilot voice, scheduling, opt-in & Ogg Opus tests
├── package.json           # ESM module config, scripts & dependencies
└── .gitignore             # Excludes .env, keys.txt, .vercel, node_modules, rasa caches
```

## Setup & Verification Instructions
1. Clone the repository and run `npm install`
2. Copy `.env.example` to `.env` and populate credentials (`VERIFY_TOKEN`, `WHATSAPP_TOKEN`, `PHONE_NUMBER_ID`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, optional `WHATSAPP_APP_SECRET`, `OPENCAGEDATA_API`, `CRON_SECRET`)
3. Apply `schema.sql` and `migrations/001_public_health.sql` to your Supabase project
4. Set `HEALTH_WORKER_KEY`, `CRON_SECRET`, and `WHATSAPP_APP_SECRET` (required on Vercel to enable voice & alert commands)
5. Verify live external APIs: `npm run verify`
6. Run locally: `npm run dev` (watch mode) or `npm start`
7. Run alert scripts manually if needed: `npm run alerts:vaccination` / `npm run alerts:outbreak`

## Current Status
Live and verified in production on Vercel (`https://swasthyasathi-rho.vercel.app`) with Supabase (`mxwbrxlmrmyhmqjfhwbw`), Meta WhatsApp Cloud API (`1562668046926974` connected), Google Gemini (`gemini-3.5-flash-lite` + `gemini-3.1-flash-tts-preview`), and unified NLU + dual text/voice responses active end-to-end.
