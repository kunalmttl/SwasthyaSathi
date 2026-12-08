# Forensic Walkthrough Report: SwasthyaSathi

> **Production Update Addendum (2026-12-07):** This report reflects the initial pre-deployment codebase audit (`2026-07-09`). Following the walkthrough, the codebase was migrated and deployed live to Vercel (`https://swasthyasathi-rho.vercel.app`) with key changes:
> - **AI Engine**: Migrated from Perplexity `sonar` to **Google Gemini (`gemini-3.5-flash-lite`)** with `inlineData` image support and Gemini + MyMemory translation fallbacks (`services.js`, `chat.js`).
> - **Database**: Provisioned Supabase project `mxwbrxlmrmyhmqjfhwbw` (`ap-south-1`), created [schema.sql](file:///d:/SwasthyaSathi/schema.sql) with partial indexes and Row Level Security enabled, and added `checkDatabaseHealth()` in [db.js](file:///d:/SwasthyaSathi/db.js).
> - **Geocoding**: Added automatic OpenStreetMap Nominatim fallback (`parseNominatimResult`) when OpenCage fails.
> - **Bug Fixes & Security**: Fixed `"type": "module"` in `package.json`, fixed non-English `imageDescriptionPrompt` crash and WhatsApp 20-char/24-char length limits in `onboarding.js`, fixed `"Ask a Question"` `native_language` lockout, enforced `user.consent !== false` before saving `chat_history`, added optional `X-Hub-Signature-256` signature verification (`verifyMetaSignature`), message deduplication, `/health`, `/privacy`, `/terms`, and Vercel Cron endpoints (`/api/cron/*`) via [vercel.json](file:///d:/SwasthyaSathi/vercel.json).
> - **Testing & Live Verification**: Added automated unit/endpoint tests ([tests/app.test.js](file:///d:/SwasthyaSathi/tests/app.test.js), `npm test`) and live integration diagnostics ([scripts/verify.js](file:///d:/SwasthyaSathi/scripts/verify.js), `npm run verify`).

## 1. Project Name & One-Line Purpose
**SwasthyaSathi** is a multilingual, AI-powered WhatsApp chatbot designed to democratize public healthcare access, symptom analysis, and localized health alert dissemination across rural India.

---

## 2. Problem It Solves
Rural regions in India suffer from a massive healthcare accessibility gap. Rural patients face:
- **Language barriers** when seeking medical guidance (where English or standard Hindi is not their native dialect).
- **Difficulty in accessing verified health advice** instantly.
- **Missed public health actions** due to lack of local awareness of disease outbreaks and nearby vaccination drives.
- **Literacy and technology hurdles** in using complex native apps or web platforms.

By using WhatsApp—the most widely adopted, simple communication channel in India—**SwasthyaSathi** provides a conversational, multilingual onboarding flow, allows patients to query symptoms (both via text and image inputs like prescriptions or skin conditions), and distributes proactive, location-based notifications regarding active disease outbreaks and vaccine availability.

---

## 3. Full Tech Stack
Based on direct inspection of [package.json](file:///d:/SwasthyaSathi/package.json) and source files, the project is structured as a modular Node.js backend:

- **Runtime & Language**: Node.js, written in JavaScript (ES6 Modules).
- **Core Server Framework**: Express.js (`^5.1.0`) for hosting HTTP endpoints and webhook integration.
- **Database Layer**: Supabase (PostgreSQL) using the official client library `@supabase/supabase-js` (`^2.57.4`).
- **External Integration Request Client**: Axios (`^1.12.2`) for REST APIs and WhatsApp messages, plus node-fetch (`^3.3.2`) for CoWIN API calls.
- **Translation Services**: Localized key-value static translations in [onboarding.js](file:///d:/SwasthyaSathi/onboarding.js#L13-L259) coupled with the free Google Translate API wrapper `@vitalets/google-translate-api` (`^9.2.1`) for dynamic messages.
- **Medical AI Reasoning**: Perplexity AI API (specifically calling the `sonar` model) for context-rich symptom and vision analysis.
- **Geocoding API**: OpenCage Geocoding API (`opencagedata.com`) for converting coordinates to administrative boundaries.
- **WhatsApp Integration**: Meta WhatsApp Cloud API (Graph API versions `v20.0` for image queries and `v23.0` for messaging payloads).
- **Environment Management**: dotenv (`^17.2.2`).
- **Body Parsing Middleware**: body-parser (`^2.2.0`).

---

## 4. Architecture Overview
The application follows a monolithic, modular event-driven (webhook) architecture where incoming user requests are processed stateless, and configuration is loaded dynamically from the environment.

### Text-Based Architecture Flow:
```
                                +-------------------+
                                |   WhatsApp User   |
                                +---------+---------+
                                          |
                        User Msg (Text / Location / Image)
                                          |
                                          v
+-------------------+           +---------+---------+
|   WhatsApp Cloud  +---------->+   Express Server  | [index.js](file:///d:/SwasthyaSathi/index.js)
|        API        | (Webhook) |   (Port 5000)     |
+-------------------+           +---------+---------+
                                          |
                                 processOnboardingMessage
                                          |
                                          v
                                +---------+---------+
                                |  Onboarding Flow  | [onboarding.js](file:///d:/SwasthyaSathi/onboarding.js)
                                |  State Machine    |
                                +---------+---------+
                                     /         \
                      (If Registered)           (If Registering)
                                   /             \
                                  v               v
                        +---------+---------+   +---------+---------+
                        |   Chat Processor  |   |    Database     | [db.js](file:///d:/SwasthyaSathi/db.js)
                        |    [chat.js](file:///d:/SwasthyaSathi/chat.js)      |   |    (Supabase)   |
                        +---------+---------+   +---------+---------+
                                  |
                           runAnalysisPipeline
                                  |
                                  v
                        +---------+---------+
                        | Translation Service| [services.js](file:///d:/SwasthyaSathi/services.js) (Google Translate)
                        +---------+---------+
                                  |
                           Translate to EN
                                  |
                                  v
                        +---------+---------+
                        |  AI Medical Model | [services.js](file:///d:/SwasthyaSathi/services.js) (Perplexity API)
                        +---------+---------+
                                  |
                          Translate to Native
                                  |
                                  v
                        +---------+---------+
                        |   WhatsApp User   | (Response delivery via WhatsApp API)
                        +-------------------+
```

### Flow Breakdown:
1. **Ingress**: WhatsApp Cloud API sends payload requests via HTTP POST to the backend webhook endpoint `/webhook` defined in [index.js](file:///d:/SwasthyaSathi/index.js#L34-L49).
2. **Router & Onboarding State Machine**: The server calls `processOnboardingMessage` in [onboarding.js](file:///d:/SwasthyaSathi/onboarding.js#L550).
   - If the user phone is unrecognized, a profile row is created in Supabase (`db.js`), and the user is sent an interactive "welcome" button message.
   - The user proceeds step-by-step through a state machine (`onboarding_step` field in Supabase): language selection -> full name -> age -> gender -> location -> chronic conditions -> consent agreements.
3. **Context Retrieval & Message Processing**: Once onboarding is complete (`onboarding_step === 'done'`), messages are routed to `processChatMessage` in [chat.js](file:///d:/SwasthyaSathi/chat.js#L12).
4. **Multimodal Analysis Pipeline**:
   - If the user sends an image message, the state machine saves the `pending_media_id` in Supabase and prompts the user for text.
   - When the description is sent, the image is fetched from Meta's servers, base64 encoded via `getImageAsBase64` in [services.js](file:///d:/SwasthyaSathi/services.js#L174), and cleared from the database.
   - The user query is translated to English (`translateText` in [services.js](file:///d:/SwasthyaSathi/services.js#L17)).
   - Perplexity AI evaluates the text and image alongside the patient's age, gender, location, and chronic conditions (`getPerplexityAnalysis` in [services.js](file:///d:/SwasthyaSathi/services.js#L53)).
   - The structured medical feedback is translated back into the user's native language and delivered via WhatsApp.
5. **Background Automation**: Standalone scripts [vaccination.js](file:///d:/SwasthyaSathi/vaccination.js) and [outbreak.js](file:///d:/SwasthyaSathi/outbreak.js) execute periodically (e.g. via system crons), grouping users by pincode/state, querying active database records or external endpoints (CoWIN), and pushing broadcast warning payloads via the WhatsApp Cloud API.

---

## 5. Core Features
Each feature listed is mapped to the corresponding source file and functions that implement it:

- **👥 Interactive Multilingual Onboarding**:
  - Implemented in [onboarding.js](file:///d:/SwasthyaSathi/onboarding.js#L550) via `processOnboardingMessage`.
  - Supports 9 languages (English, Hindi, Bengali, Telugu, Tamil, Gujarati, Marathi, Punjabi, Urdu) using static dictionaries for user-facing instructions and interactive lists.
  - Multi-stage setup handled via `handleTextReply` (line 680), `handleButtonReply` (line 625), and `handleListReply` (line 662).
- **📍 Smart Location Resolution**:
  - Converts coordinates sent via WhatsApp's "Share Location" feature into administrative metadata (pincode, district, subdistrict, city, state, country) using the OpenCage reverse geocoding API.
  - Implemented in [services.js](file:///d:/SwasthyaSathi/services.js#L133) via `getAddressFromCoords` and coordinated in `handleLocationReply` in [onboarding.js](file:///d:/SwasthyaSathi/onboarding.js#L601).
- **🧠 Medical & Vision AI Query Pipeline**:
  - Evaluates user health queries in native languages. Fetches pending image uploads, converts them to base64, translates the input to English, performs clinical reasoning using Perplexity AI, translates the response back, and notifies the user.
  - Implemented in [chat.js](file:///d:/SwasthyaSathi/chat.js#L77) via `runAnalysisPipeline`, referencing `translateText`, `getImageAsBase64`, and `getPerplexityAnalysis` in [services.js](file:///d:/SwasthyaSathi/services.js).
- **🚨 Outbreak Warning Broadcasts**:
  - Automatically queries the `public_outbreaks` table to identify ongoing, active outbreaks matching each user's registered state and broadcasts alert cards to their WhatsApp.
  - Implemented in [outbreak.js](file:///d:/SwasthyaSathi/outbreak.js#L65) via `sendOutbreakAlerts` and `fetchActiveOutbreaksByState`.
- **💉 CoWIN Vaccination Drive Alerts**:
  - Groups users by location, hits the official Indian government CoWIN calendar API to query active vaccination sessions, and schedules a list-view message.
  - Implemented in [vaccination.js](file:///d:/SwasthyaSathi/vaccination.js#L82) via `sendVaccinationAlerts` and `fetchVaccinationSessions`.
- **⚙️ Profile Erasure (Reset Command)**:
  - Deletes user profile records from the database if they send the "reset profile" message, allowing them to re-start onboarding.
  - Implemented in [chat.js](file:///d:/SwasthyaSathi/chat.js#L23).

---

## 6. Directory Structure Explained
- [index.js](file:///d:/SwasthyaSathi/index.js): Serves as the main Express.js application server. Initializes listening ports, configures parsing middlewares, and exposes `/webhook` GET (for Meta registration) and POST (for incoming messages) routes.
- [onboarding.js](file:///d:/SwasthyaSathi/onboarding.js): Houses the registration flow state machine, multi-language prompt tables, and functions mapping to interactive WhatsApp list/button UI components.
- [chat.js](file:///d:/SwasthyaSathi/chat.js): Manages message processing once user setup is complete. Handles image data retrieval, coordinates translation steps, and invokes Perplexity analysis.
- [services.js](file:///d:/SwasthyaSathi/services.js): Integrates the chatbot with third-party web APIs. Implements Google Translate API wrappers, Perplexity reasoning logic, OpenCage geocoding queries, and WhatsApp media downloading.
- [db.js](file:///d:/SwasthyaSathi/db.js): Contains Supabase connection configurations and abstract SQL queries to interact with the database tables.
- [outbreak.js](file:///d:/SwasthyaSathi/outbreak.js): Standalone script that queries active outbreaks in Supabase and sends alerts to matching users grouped by state.
- [vaccination.js](file:///d:/SwasthyaSathi/vaccination.js): Standalone script that calls the CoWIN API based on registered pincodes and sends nearby vaccine calendar sessions to users.
- [testSupabase.js](file:///d:/SwasthyaSathi/testSupabase.js): Helper script to insert and select test database records to verify Supabase configurations.
- [supabaseClient.js](file:///d:/SwasthyaSathi/supabaseClient.js): Minimal Supabase connection script (unused in the main codebase).
- [readme.md](file:///d:/SwasthyaSathi/readme.md): Project overview, documentation, setup steps, and hackathon presentation outlines.
- [project_state.md](file:///d:/SwasthyaSathi/project_state.md): Log of completed work, technical debt, and missing features.
- [context.md](file:///d:/SwasthyaSathi/context.md): General contextual summary.
- [resources/](file:///d:/SwasthyaSathi/resources): Contains visual assets (PDF slide deck, PowerPoint presentations, and demonstration mp4 videos).

---

## 7. Data Models & Schema
The project uses PostgreSQL hosted on Supabase, interacting with two main tables:

### 1. `users` Table
Stores patient identities, preferences, and onboarding progress states.
- `id`: (UUID, Primary Key)
- `phone_number` (text, unique): User's WhatsApp number.
- `onboarding_step` (text): State indicator (`'start'`, `'language'`, `'name'`, `'age'`, `'gender'`, `'location'`, `'conditions'`, `'consent'`, `'done'`, or `null`).
- `preferred_channel` (text): Default channel preference (hardcoded to `'whatsapp'`).
- `created_at` (timestamptz): Row creation timestamp.
- `last_active` (timestamptz): Timestamp updated on every user interaction.
- `full_name` (text, nullable): User's name.
- `age` (integer, nullable): User's age.
- `gender` (text, nullable): `'Male'`, `'Female'`, or `'Other'`.
- `latitude` / `longitude` (numeric, nullable): Coords from shared WhatsApp locations.
- `pincode` (text, nullable): 6-digit address code.
- `district` / `subdistrict` / `city` / `state` (text, nullable): Administrative regions.
- `chronic_conditions` (text[], nullable): Array of chronic conditions (e.g. `['Diabetes']`).
- `consent` (boolean, nullable): Consent indicator for health data storage.
- `verified` (boolean): Flags if a user can access the Chatbot.
- `native_language` (text, nullable): Stored ISO language code (e.g. `'hi'`, `'bn'`).
- `pending_media_id` (text, nullable): Temporarily stores a WhatsApp media ID while waiting for description text.
- *`height_cm` / `weight_kg` (numeric, nullable)*: Fields created in the test suite ([testSupabase.js](file:///d:/SwasthyaSathi/testSupabase.js)) but never referenced in the active codebase.

### 2. `chat_history` Table
Logs patient queries and AI responses.
- `id`: (UUID, Primary Key)
- `user_id` (UUID, Foreign Key): References `users(id)`.
- `message_in` (text): Incoming user text message.
- `message_out` (text): Outgoing AI analysis answer.
- `created_at` (timestamptz): Chat entry creation time.

### 3. `public_outbreaks` Table
Stores disease alerts (read by [outbreak.js](file:///d:/SwasthyaSathi/outbreak.js#L50) to filter by state).
- `state` (text): Targeted state region.
- `disease` (text): Name of the disease (e.g., Dengue, Malaria).
- `district` (text): Localized outbreak source.
- `cases` (integer): Count of reported cases.
- `status` (text): Severity indicator (e.g. `"Active"`, `"Ended"`).

---

## 8. External Dependencies & Integrations
- **WhatsApp Business Cloud API**:
  - Inbound webhook payloads received at POST `/webhook`.
  - Outbound interactive messaging via `https://graph.facebook.com/v23.0/${PHONE_NUMBER_ID}/messages`.
  - Media details fetched from `https://graph.facebook.com/v20.0/${mediaId}` to download image buffers.
- **Perplexity AI API**:
  - Queries `https://api.perplexity.ai/chat/completions` using the `sonar` model. Passes system prompts containing patient metadata alongside user text/image inputs.
- **OpenCage Reverse Geocoding API**:
  - Hits `https://api.opencagedata.com/geocode/v1/json` using user coordinates to resolve address structures.
- **CoWIN API (Ministry of Health & Family Welfare, India)**:
  - Hits `https://cdn-api.co-vin.in/api/v5/appointment/sessions/public/calendarByPin` to query calendar vaccination events.
- **Google Translate API wrapper**:
  - Uses `@vitalets/google-translate-api` to scrape translation results.

---

## 9. Setup/Run Instructions
Verified against the actual configuration variables and package settings:

1. **Clone the Repo & Install Dependencies**:
   ```bash
   git clone https://github.com/kunalmttl/SwasthyaSathi.git
   cd SwasthyaSathi
   npm install
   ```
2. **Environment Configuration**:
   Create a `.env` file in the root directory (matching [env values](file:///d:/SwasthyaSathi/.env)):
   ```env
   VERIFY_TOKEN=SwasthyaSathi_KAMPA
   WHATSAPP_TOKEN=your_meta_whatsapp_token
   PHONE_NUMBER_ID=your_whatsapp_phone_number_id
   PORT=5000
   SUPABASE_URL=your_supabase_project_url
   SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
   SUPABASE_KEY=your_supabase_key
   PERPLEXITY_API_KEY=your_perplexity_api_key
   OPENCAGEDATA_API=your_opencage_data_key
   ```
3. **Start the Webhook Server**:
   ```bash
   node index.js
   ```
   *(Note: The README recommends `npm run dev`, but [package.json](file:///d:/SwasthyaSathi/package.json#L5-L7) only includes a dummy test script. There is no dev runner like `nodemon` configured in `devDependencies` or scripts, so `node index.js` is the correct run command.)*
4. **Trigger Alert Scripts**:
   Ensure user states/pincodes exist in the database, then execute:
   ```bash
   node vaccination.js
   node outbreak.js
   ```

---

## 10. Known Gaps, TODOs, or Inconsistencies
During the walkthrough, several differences between the documentation (README/Context files) and the actual source code were identified:

1. **Rasa NLU Integration Absent**:
   - The README states Rasa NLU classifies user intents. However, there is no Rasa integration logic in the codebase; the NLU router is entirely bypassed. In [index.js](file:///d:/SwasthyaSathi/index.js#L43) all inputs route directly to onboarding/chat.
2. **IndicTrans2 Discrepancy**:
   - The documentation references IndicTrans2 for Indic language translation. The code, however, translates text using a free Google Translate web-scraping wrapper (`@vitalets/google-translate-api`) inside [services.js](file:///d:/SwasthyaSathi/services.js#L30).
3. **No Webhook Signature Verification**:
   - The POST `/webhook` route in [index.js](file:///d:/SwasthyaSathi/index.js#L34) parses payloads from WhatsApp directly without validating the `X-Hub-Signature-256` header (using Meta's App Secret). This presents a security vulnerability, as anyone can post mock payloads to trigger translation and AI credits.
4. **Unused Dependencies in package.json**:
   - `@google-cloud/translate` and `google-input-tool` are declared as dependencies but are never imported or used.
   - `crypto` (obsolete npm package) is declared as a dependency and imported in [index.js](file:///d:/SwasthyaSathi/index.js#L3) but is never used.
   - `axios` is imported in `index.js` but never used inside that file.
5. **Database Schema Mismatches**:
   - The test script [testSupabase.js](file:///d:/SwasthyaSathi/testSupabase.js#L20-L21) inserts fields `height_cm` and `weight_kg`. These are missing from the main application onboarding flow.
   - Variables like `TEXTBEE_API` and `DEVICE_ID` are present in `.env` but have no references in any code files.
6. **CoWIN Calendar API Path Version**:
   - In [vaccination.js](file:///d:/SwasthyaSathi/vaccination.js#L12), the API endpoint is configured with `/api/v5/`. Historically, the CoWIN API versions were `/api/v2/`. Additionally, CoWIN endpoints may be deprecated or unresponsive post-pandemic, making this dependency a potential failure point.
7. **No In-Process Cron Scheduler**:
   - Alert scripts are designed as separate files meant to be triggered externally. There is no runtime scheduler (like `node-cron`) configured inside the main web server process.
8. **Lack of Automated Testing Suite**:
   - No unit or integration testing is configured (only the manual database insert script `testSupabase.js`).

---

## 11. Suggested Elevator Pitch
"SwasthyaSathi is a multilingual, AI-driven public health assistant designed for WhatsApp to bridge rural India's healthcare access gap. Developed on Node.js and Supabase, it leverages a custom state machine to handle interactive onboarding across 9 local languages, geocodes coordinates via OpenCage to deliver localized CoWIN vaccination calendar sessions and disease outbreak alerts, and implements a multimodal analysis pipeline using Perplexity's Sonar LLM to analyze symptoms and prescription images."
