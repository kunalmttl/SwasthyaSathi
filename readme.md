
---

<div align="center">
  <img src="public/swasthyasathi_logo.svg" alt="SwasthyaSathi Logo" width="100"/>
  <br/>
  <h1>SwasthyaSathi - AI-Driven Public Health Chatbot</h1>
  <p>A multilingual, AI-powered WhatsApp chatbot designed to democratize healthcare access and awareness across rural India.</p>

  <p>
    <a href="#-key-features">Key Features</a> •
    <a href="#-tech-stack--architecture">Tech Stack</a> •
    <a href="#-project-showcase">Showcase</a> •
    <a href="#-getting-started">Setup</a>
  </p>
</div>

<!-- Optional: replace the YouTube link with your final demo video -->
[![DEMO VIDEO](https://img.youtube.com/vi/Y_kK3CRe0d4/maxresdefault.jpg)](https://youtube.com/shorts/Y_kK3CRe0d4?si=_LNzr25sGj0UVhyt)

---

## 🩺 About The Project

**SwasthyaSathi** is an **AI-driven public health chatbot** built for the **Smart India Hackathon 2025** by **Team Null & Void Inc.**

Our mission is simple yet powerful:
> To bridge India's rural healthcare gap by making verified medical information instantly accessible — in every language, through the simplest platform: WhatsApp.

This chatbot allows users to:
- Ask health-related questions in their local language.
- Receive AI-generated insights for symptoms or images (like rashes or prescriptions).
- Get real-time **vaccination and outbreak alerts**.
- Directly contact verified doctors for emergencies.

The result: a **proactive, multilingual, AI-powered health assistant** that transforms healthcare from **reactive to preventive**.

---

## ✨ Key Features

- **🗣️ Multilingual Onboarding:** Interactive registration across 9 built-in prompt languages (`en`, `hi`, `bn`, `te`, `ta`, `gu`, `mr`, `pa`, `ur`) and a 22-language selector list with Google Translate + Gemini/MyMemory fallbacks.
- **🧠 Hybrid NLU & LangGraph Workflow Engine (`nlu.js`, `workflow.js`, `chat.js`):** Two-stage intent classification (fast deterministic rules + confidence-gated multimodal Gemini classifier + heuristic fallback) connected to a **`@langchain/langgraph` `StateGraph`** covering 10 intents (`medical_query`, `prescription_analysis`, `nearby_hospitals`, `vaccination_session`, `vaccination_schedule`, `emergency`, `onboarding_settings`, `asha_handoff`, `greeting`, `unknown`) with guided menus and zero dead ends.
- **💊 Prescription & Medical Report Analysis (`services.js`, `workflow.js`):** Dedicated vision prompt (`getPrescriptionAnalysis`) extracts legible medicines, dosages, purpose, precautions, and doctor verification questions from uploaded prescription/lab report images—or prompts seamlessly for a photo if requested by text or voice.
- **⚙️ In-Chat Settings & Onboarding Menus (`whatsapp.js`, `onboarding.js`, `chat.js`):** Interactive WhatsApp Main Menu and Settings Menu let users switch languages (`change language to Hindi`), update GPS location/pincode, toggle health alerts, edit full profile, or erase data anytime without getting stuck mid-flow.
- **🎙️ Voice-First & Dual Text + Voice Output (`speech.js`, `public-health.js`):** Understands multilingual voice notes via Gemini audio NLU and replies with **both** localized text in the user's database `native_language` (or detected spoken language) **and** a synthesized Ogg Opus voice message (`gemini-3.1-flash-tts-preview` + FFmpeg).
- **🏥 Nearby Hospital & Vaccination Lookup (`services.js`, `vaccination.js`):** Finds nearby hospitals ranked by distance via OpenStreetMap Nominatim (or prompts for location if unknown) and checks worker-published vaccination sessions (`health_notices`) with CoWIN `v5` fallback.
- **🩺 Medical & Vision AI:** Powered by **Google Gemini (`gemini-3.5-flash-lite`)**, accepting text and WhatsApp images (captioned or follow-up descriptions) for structured health analysis.
- **🔔 Local Health Worker Notices & Proactive Alerts:** `/health-worker` publisher UI + `/api/cron/*` endpoints and CLI scripts (`public-health.js`) for local vaccination sessions and district outbreak advisories (see [PUBLIC_HEALTH_PILOT.md](PUBLIC_HEALTH_PILOT.md)).
- **☁️ Scalable User Database:** Stores user profiles, preferences, and consent in **Supabase (PostgreSQL)** with Row Level Security (RLS).
- **💬 WhatsApp Integration:** Real-time conversation using the official Meta WhatsApp Cloud API (`v23.0`).
- **📍 Smart Location Detection:** Resolves WhatsApp “Share Location” coordinates to pincode/district/state using OpenCage with automatic OpenStreetMap Nominatim fallback.
- **🔐 Privacy & Safety-First Design:** Consent-gated chat history logging, mandatory medical disclaimers, `reset profile` erasure, and optional `X-Hub-Signature-256` webhook verification.

---

## 🛠️ Tech Stack & Architecture

This project is built as a **modular Node.js application**, designed for scalability, automation, and multilingual support.

### Backend:
| Category | Technology |
| :--- | :--- |
| **Framework** | **Node.js** with **Express.js** |
| **Database** | **Supabase (PostgreSQL)** |
| **AI, Workflows & NLU** | **LangGraph (`@langchain/langgraph`)**, **Google Gemini API (`gemini-3.5-flash-lite`)**, **Google Translate / MyMemory fallback** |
| **Image Handling** | WhatsApp Media API (`v23.0`) + Gemini Vision (`inlineData`) |
| **Geocoding** | OpenCage API + OpenStreetMap Nominatim fallback |
| **Automation** | Vercel Cron Jobs (`/api/cron/*`) & standalone Node.js scripts |
| **Hosting** | **Vercel Serverless** (`https://swasthyasathi-rho.vercel.app`) |
| **Integration** | **WhatsApp Cloud API (`v23.0`)** for real-time messaging |
| **Environment Management** | `.env` variables (see `.env.example`, ignored via `.gitignore`) |

### Core Architectural Concepts:
- **Stateful Onboarding + Stateless Webhook:** Finite-state onboarding persisted in Supabase → registered users route straight to multimodal Gemini triage.
- **Resilient Fallbacks:** Translation falls back from Google Translate to Gemini and MyMemory; reverse geocoding falls back from OpenCage to OpenStreetMap Nominatim.
- **Multimodal Analysis:** Accepts text + image (`inlineData`) + location inputs with user consent checks.
- **Proactive Automation:** Outbreak and CoWIN `v5` vaccination alerts run via Vercel Cron (`/api/cron/outbreaks`, `/api/cron/vaccinations`) or standalone CLI scripts.

---

## 📸 Project Showcase

Below are key screens and scenarios you can capture for your README or presentation:

- [ ] **Multilingual Onboarding Flow:** Demonstrating the welcome message and registration in Hindi.
- [ ] **Chat Interaction:** Example of user asking a medical question and receiving AI-assisted reply.
- [ ] **Image Query Flow:** User uploads image of prescription or rash for analysis.
- [ ] **Outbreak Alert Notification:** Automatic alert message with district-level data.
- [ ] **Vaccination Drive Alert:** Scheduled message about a nearby vaccination event.
- [ ] **Emergency Routing:** Example of chatbot detecting a critical case and connecting to doctor.

---

## 🧠 System Architecture Overview

**1️⃣ User Interaction Layer**
- Users communicate via WhatsApp.
- Messages (text, image, or location) are received through **WhatsApp Cloud API**.

**2️⃣ Onboarding & Hybrid NLU Router (`nlu.js`, `workflow.js`)**
- Finite state machine in `onboarding.js` collects language, demographics, location, chronic conditions, and explicit consent, with safety/settings escape hatches.
- Two-stage hybrid NLU classifies voice notes, text, and images before routing through the `@langchain/langgraph` `StateGraph` (`workflow.js`) across clinical queries, prescription scans, hospital lookups, vaccination sessions/schedules, ASHA handoff, interactive Settings/Main menus, or fallback guidance.

**3️⃣ AI Analyzer & Dual Text + Voice Output**
- Uses **Google Gemini API (`gemini-3.5-flash-lite`)** for NLU classification and multimodal clinical triage reasoning (text + Base64 `inlineData` images).
- Replies are localized into the user's DB `native_language` (falling back to detected spoken language) and delivered as **both** WhatsApp text and an Ogg Opus voice note (`gemini-3.1-flash-tts-preview` + `@ffmpeg-installer/ffmpeg`).

**4️⃣ Database Layer**
- **Supabase** stores:
  - User profile
  - Language preference
  - Consent info
  - Location
  - Health interaction history (optional)

**5️⃣ Automation Layer**
- Independent Node.js scripts:
  - `vaccination.js` → Fetches and notifies users about drives.
  - `outbreak.js` → Fetches disease alerts from official sources.
- Can be run daily using **Cron Jobs** or serverless triggers.

---

## 🧩 Directory Structure (Simplified)

```
SwasthyaSathi/
│
├── index.js               # Main Express server, webhooks, /health, /privacy, /terms, /health-worker & cron routes
├── nlu.js                 # Hybrid two-stage NLU (deterministic rules + Gemini multimodal + fallback)
├── workflow.js            # @langchain/langgraph StateGraph zero-dead-end intent execution pipeline
├── whatsapp.js            # WhatsApp Cloud API senders, translations, Main Menu & Settings Menu
├── public-health.js       # Pilot webhook adapter, local notice API logic & opt-in alert dispatching
├── speech.js              # PCM-to-Ogg-Opus converter & Gemini TTS voice uploader
├── asha.js                # ASHA worker queue router & portal endpoints
├── asha.html              # Mobile-friendly English/Odia ASHA worker inbox UI (/asha)
├── asha-client.js         # ASHA worker inbox browser client
├── worker.html            # Local health worker notice publisher UI
├── chat.js                # WhatsApp message, image, location & interactive alert handling
├── onboarding.js          # Multilingual user registration state machine & WhatsApp UI builders
├── outbreak.js            # Legacy outbreak data fetch & alert broadcaster
├── vaccination.js         # Legacy CoWIN v5 vaccination drive alert broadcaster
├── services.js            # Gemini AI, translation fallbacks, geocoding, hospital search & WhatsApp media fetch
├── db.js                  # Active Supabase client, health check & CRUD helpers
├── schema.sql             # Base PostgreSQL schema with partial indexes & RLS policies
├── migrations/
│   ├── 001_public_health.sql # Public-health pilot tables & opt-in columns
│   └── 002_asha_portal.sql   # ASHA worker tables, RLS & transactional RPCs
├── ASHA_PORTAL.md         # ASHA worker portal setup & verification guide
├── PUBLIC_HEALTH_PILOT.md # Pilot deployment, pricing & verification guide
├── vercel.json            # Vercel Express bundling, ffmpeg includeFiles & daily Cron configuration
├── .env.example           # Environment variable template
├── scripts/verify.js      # Live API & DB integration verifier (`npm run verify`)
├── tests/                 # Automated unit, pilot & endpoint test suites (`npm test`)
├── .gitignore             # Ignores .env, keys.txt, .vercel, node_modules, etc.
└── package.json           # Project metadata, ESM config & npm scripts
```

---

## 🚀 Getting Started

Follow these steps to set up the project locally:

### 1. Clone the repository:
```bash
git clone https://github.com/kunalmttl/SwasthyaSathi.git
cd SwasthyaSathi
```

### 2. Configure Environment Variables & Database:

Copy `.env.example` to `.env` and fill in your credentials (`VERIFY_TOKEN`, `WHATSAPP_TOKEN`, `PHONE_NUMBER_ID`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, etc.), then apply [schema.sql](schema.sql) to your Supabase database.

### 3. Install Dependencies:

```bash
npm install
```

### 4. Verify & Test:

```bash
npm test          # Run automated unit & webhook endpoint tests
npm run verify    # Verify live Supabase, WhatsApp, Gemini, Geocoding, Translation & CoWIN APIs
```

### 5. Run Locally or Deploy:

```bash
npm run dev       # Local server with watch mode (port 5000)
npm start         # Standard local start
```

### 6. Run Automated Alert Scripts (optional):

```bash
npm run alerts:vaccination
npm run alerts:outbreak
```

Your WhatsApp-based chatbot is ready locally or via Vercel (`vercel deploy --prod`).

---

## 💡 Future Roadmap

| Phase       | Feature                                 | Description                                                 |
| :---------- | :-------------------------------------- | :---------------------------------------------------------- |
| **Phase 2** | 🎙️ Voice Queries *(Live)*              | Voice NLU classification + dual localized text and Ogg Opus audio replies. |
| **Phase 3** | 💊 Prescription-based Reminders         | Analyze prescription images and schedule medication alerts. |
|             | 🤰 Pregnancy Journey Tracker            | Personalized guidance for expectant mothers.                |
| **Phase 4** | 🏥 Government Health Record Integration | Connect ABHA & CoWIN APIs for verified data access.         |
| **Phase 5** | 👩‍⚕️ Clinic & Hospital Locator *(Live)* | Finds nearby hospitals via OpenStreetMap Nominatim with distance & Maps links. |

---

## 🌍 Impact & Vision

| Impact Area                | Description                                                          |
| :------------------------- | :------------------------------------------------------------------- |
| **Rural Empowerment**      | Brings healthcare to users with basic phones.                        |
| **Multilingual Inclusion** | Communicates fluently in local Indian languages.                     |
| **Healthcare Efficiency**  | Frees doctors from repetitive queries.                               |
| **Proactive Ecosystem**    | Moves healthcare from reactive to preventive.                        |
| **Health Equity**          | Ensures everyone, regardless of literacy, gets reliable information. |

---

## 🧠 Key Differentiators

* **WhatsApp-first platform** — no apps or websites required.
* **Deep multilingual AI** — powered by Google Gemini (`gemini-3.5-flash-lite`) with multi-provider translation fallbacks.
* **Safety-first AI pipeline** — intercepts emergencies.
* **Proactive automation** — daily health alerts & reminders.
* **Scalable & modular backend** — easy to expand with new health modules.

---


## 🏁 Conclusion

**SwasthyaSathi** reimagines healthcare accessibility for rural India using **AI, automation, and language technology** — right inside the most familiar app: **WhatsApp**.

> “Trusted health information, in every language, for everyone.”

---

### 🧩 License

This project is open-source under the **MIT License**.

---

### 🙏 Acknowledgements

Special thanks to:

* **Smart India Hackathon 2025** organizers
* **Supabase**, **Meta Cloud API**, and **Rasa** teams
* The open-source AI community for building the foundation for accessible health tech

---
