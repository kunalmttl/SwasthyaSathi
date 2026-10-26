# PROJECT SYNOPSIS

## **SWASTHYASATHI: Multilingual AI-Powered WhatsApp Healthcare Assistant for Rural Public Health Triage & Epidemic Surveillance**

---

### **ACADEMIC DETAILS & SUBMISSION METADATA**

* **Degree / Program:** Bachelor of Technology (B.Tech) in Electrical Engineering / Computer Science & Engineering
* **Academic Institution:** Punjab Engineering College (PEC) (Deemed to be University), Chandigarh
* **Department:** Department of Computer Science & Engineering / Electrical Engineering
* **Academic Session:** 2025 – 2026
* **Project Category:** Capstone Project / Major Project (AI in Healthcare & Public Systems)
* **Team / Authors:**
  * **Student 1:** Kunal Mittal (Roll No: [Insert Roll No])
  * **Student 2:** [Team Member Name] (Roll No: [Insert Roll No])
  * **Student 3:** [Team Member Name] (Roll No: [Insert Roll No])
  * **Student 4:** [Team Member Name] (Roll No: [Insert Roll No])
* **Project Supervisor / Guide:** [Supervisor Name, Designation, Department, PEC Chandigarh]

---

## 1. Project Title & Abstract

### **Title:**
**SwasthyaSathi: A Scalable, Multilingual, WhatsApp-Native Conversational AI System for Rural Health Guidance, Multimodal Symptom Assessment, and Proactive Disease Surveillance.**

### **Abstract:**
In developing nations like India, rural communities face critical barriers to primary healthcare, including acute shortages of medical personnel, geographical isolation, language divergence, and low digital literacy. Conventional digital health interventions rely heavily on standalone smartphone applications or web portals that require significant device storage, high-bandwidth connectivity, and complex user navigation—creating a steep adoption barrier for rural citizens. 

**SwasthyaSathi** addresses this challenge by deploying a zero-install, multilingual conversational healthcare platform on **WhatsApp**—the most ubiquitous messaging medium in India. The proposed system features an interactive onboarding state machine supporting major scheduled Indian languages, an intelligent hybrid NLP pipeline combining intent classification with advanced Large Language Model (LLM) clinical reasoning, multimodal analysis of medical images (e.g., dermatological conditions and prescription verification), and automated reverse-geocoding for proactive public health notifications (such as CoWIN vaccination schedules and localized communicable disease outbreak containment alerts). Designed with a privacy-first consent model and automated safety guardrails, SwasthyaSathi transitions rural healthcare from a reactive, delayed intervention paradigm to a proactive, accessible, and preventive ecosystem.

---

## 2. Introduction & Background

India's rural population accounts for approximately 65% of the total demographic, yet possesses access to less than 30% of the country’s healthcare infrastructure and medical practitioners. The rural doctor-to-patient ratio remains significantly lower than the World Health Organization (WHO) recommended threshold of 1:1,000. Consequently, minor illnesses frequently escalate into critical conditions due to delayed diagnosis, reliance on unqualified local practitioners, or absence of localized public health alerts during seasonal outbreaks (e.g., Dengue, Malaria, Cholera).

While government and private sector initiatives have rolled out digital portals and telemedicine mobile applications, their penetration in rural districts is severely hindered by:
1. **The App Installation Barrier:** Limited smartphone storage, reluctance to install unfamiliar apps, and recurring authentication hurdles.
2. **The Linguistic Divide:** Predominance of English or formal standard Hindi interfaces that fail to cater to vernacular dialects and linguistic diversity.
3. **Information Asymmetry:** Lack of personalized, push-based awareness regarding government vaccination drives and communicable disease hotspots.

To bypass these friction points, SwasthyaSathi leverages the official **WhatsApp Business Cloud API**, enabling users to interact in their native tongue via interactive buttons, structured lists, text messages, location sharing, and image uploads without downloading external applications.

---

## 3. Problem Statement

To design, develop, and evaluate an automated, multilingual, AI-driven public health conversational agent that:
1. **Eliminates Technical & Literacy Barriers:** Provides a zero-download conversational interface accessible via WhatsApp across 2G/3G/4G/Wi-Fi networks.
2. **Bridges the Linguistic Gap:** Implements seamless multilingual translation and vernacular prompt handling across major Indian languages (Hindi, Bengali, Telugu, Tamil, Marathi, Gujarati, Punjabi, Urdu, and English).
3. **Delivers Safe Clinical Reasoning:** Translates patient queries, evaluates symptoms alongside personal health profiles (age, gender, chronic conditions) through clinical AI prompting, enforces medical disclaimers, and categorizes triage severity (Low / Medium / High / Critical).
4. **Enables Multimodal Query Assessment:** Ingests user-submitted visual inputs (such as skin rashes or handwritten prescription slips) alongside textual descriptions for contextual AI analysis.
5. **Provides Localized Epidemic & Immunization Intelligence:** Reverse-geocodes user coordinates to map administrative boundaries (Pincode, District, State) and pushes proactive notifications for disease outbreaks and nearby vaccination drives.

---

## 4. Project Objectives

The core objectives of the project are categorized into development, integration, and operational phases:

1. **Conversational Engine & Ingress Architecture:**
   * Develop a resilient Node.js / Express backend to ingest Meta WhatsApp Cloud API webhooks with cryptographic payload verification.
   * Construct a robust, persistent finite state machine (FSM) to guide first-time users through structured onboarding (language preference, full name, age, gender, geographic location, chronic conditions, and explicit medical data storage consent).
2. **Hybrid Natural Language Processing (NLP) & Reasoning:**
   * Implement a hybrid NLP architecture: lightweight local intent classification (Rasa NLU) for frequent FAQs and operational commands, with seamless escalation to clinical LLMs (Perplexity Sonar / Multimodal Vision LLMs) for complex medical queries.
   * Integrate deep Indian language translation utilizing high-fidelity Indic translation frameworks (IndicTrans2 / neural translation services) with bidirectional translation mapping.
3. **Multimodal Medical Vision Ingestion:**
   * Construct a secure media download pipeline via Meta’s Graph API to ingest user photographs, convert them to standard Base64 payloads, and feed them into multimodal vision-language models for assisted analysis.
4. **Geospatial & Proactive Public Health Automation:**
   * Integrate reverse-geocoding (OpenCage API) to automatically translate WhatsApp geographic coordinate pins into administrative hierarchies (State, District, Sub-district, Pincode).
   * Develop standalone automated daemon scripts to query national health endpoints (such as CoWIN API) and state outbreak surveillance databases, dispatching rate-limited, localized alert cards to registered citizens.
5. **Security, Privacy & Profile Management:**
   * Implement data privacy standards with explicit user consent storage, isolated chat history logging, and a user-triggered profile erasure ("reset profile") command complying with digital data protection principles.

---

## 5. Literature Survey & Existing Systems Review

| Solution / System | Medium / Platform | Linguistic Support | Triage & Multimodal AI | Proactive Geotargeted Alerts | Primary Limitations |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Aarogya Setu** | Native Android/iOS App | 12+ Languages | Rule-based self-assessment | Bluetooth/Proximity tracing | Requires app install; smartphone storage dependent; no generative symptom triage. |
| **CoWIN Portal** | Web Browser / SMS | Multi-lingual portal | None (Registration & booking only) | SMS OTP & schedule confirmations | Web-first; reactive searching required; no AI health assistance. |
| **Commercial Telehealth (Practo, Apollo 24/7)** | Mobile App / Web | Primarily English | Teleconsultation booking only | Marketing promotions | High consultation fees; high friction for rural and illiterate users. |
| **Proposed System (SwasthyaSathi)** | **WhatsApp Native** | **9+ Indian Languages** | **Hybrid NLU + Multimodal Clinical AI (Perplexity/Vision)** | **Automated reverse-geocoded CoWIN & Outbreak pushes** | **Zero-install, conversational, free to user, localized, and proactive.** |

---

## 6. Proposed System Architecture & Methodology

SwasthyaSathi employs a modular, event-driven, webhook-based client-server architecture backed by a scalable relational database.

```
                                 +-----------------------+
                                 |  Rural WhatsApp User  |
                                 +-----------+-----------+
                                             |
                          Text / Button / Location / Image Message
                                             |
                                             v
+------------------------+      +------------+------------+
|  Meta WhatsApp Cloud   +----->+  Backend Webhook Server |  [Node.js / Express.js]
|          API           | HTTP |  (Endpoint: /webhook)   |
+------------------------+ POST +------------+------------+
                                             |
                                  processOnboardingMessage
                                             |
                                             v
                                +------------+------------+
                                | Onboarding State Machine| <---> [PostgreSQL / Supabase]
                                |    (FSM Controller)     |       (users, chat_history)
                                +------------+------------+
                                       /           \
                       [Onboarding Done]           [In Setup]
                                     /               \
                                    v                 v
                        +-----------+-----------+   Send Interactive Form
                        |  Chat Message Router  |   (Buttons / List Menus)
                        +-----------+-----------+
                                    |
                    +---------------+---------------+
                    |                               |
          [Frequent / Navigational]       [Complex Clinical Query]
                    |                               |
                    v                               v
         +----------+----------+        +-----------+-----------+
         |   Rasa NLU Engine   |        | Multimodal Translation| (IndicTrans2 / Google API)
         |  (FAQ / Intent Map) |        |    (Native <-> EN)    |
         +---------------------+        +-----------+-----------+
                                                    |
                                                    v
                                        +-----------+-----------+
                                        | Clinical AI Reasoning | (Perplexity Sonar / Vision)
                                        | + Patient EHR Context |
                                        +-----------+-----------+
                                                    |
                                      Translate Response to Native
                                                    |
                                                    v
                                        +-----------+-----------+
                                        | WhatsApp Outbound Msg |
                                        +-----------------------+

+------------------------------------------------------------------------------------+
|                      BACKGROUND PUBLIC HEALTH AUTOMATION DAEMON                    |
|                                                                                    |
|  [Cron Schedule] ---> Fetch Outbreak Records (Supabase) ---> Group Users by State  |
|                  ---> Fetch Vaccination Drives (CoWIN)  ---> Group Users by Pincode|
|                  ---> Dispatch Localized Broadcast Cards via WhatsApp Cloud API     |
+------------------------------------------------------------------------------------+
```

### **Methodological Flow of Operation:**

1. **Webhook Ingress & Cryptographic Handshake:**
   * The Express server verifies GET requests using Meta's verification token handshake (`hub.challenge`).
   * Inbound message payloads (HTTP POST) are parsed, identifying message sender (`from`), message type (`text`, `interactive`, `location`, `image`), and payload contents.
2. **Onboarding State Machine (Finite State Machine):**
   * Unregistered numbers automatically trigger user creation in the Supabase `users` table with state `start`.
   * Users transition through states: `language` $\rightarrow$ `name` $\rightarrow$ `age` $\rightarrow$ `gender` $\rightarrow$ `location` $\rightarrow$ `conditions` $\rightarrow$ `consent` $\rightarrow$ `done`.
   * Responses use WhatsApp Interactive components (Quick Reply buttons and 10-item Paginated Section Lists) to avoid typing friction.
3. **Geospatial Processing:**
   * When a user taps WhatsApp’s native "Share Location" button, raw coordinates $(\text{latitude}, \text{longitude})$ are captured and processed via the OpenCage Geocoding API to resolve district, state, and 6-digit postal pincode.
4. **Multimodal Clinical Query Handling:**
   * If an image is uploaded, the system buffers the `media_id`, prompts the user for descriptive context, downloads the image binary via WhatsApp Graph API, and encodes it into Base64.
   * Text is normalized and translated to English.
   * The query is combined with a strict medical system prompt injecting the user's demographic profile (age, gender, location, chronic ailments).
   * The clinical AI produces a structured triage report specifying **Severity**, **Issue Summary**, **Recommended Action Steps**, **Home Remedies**, and a non-negotiable **Medical Disclaimer**.
   * The response is translated back into the user’s selected vernacular language and dispatched.
5. **Public Health Alert Daemon:**
   * Independent scheduled workers periodically query active communicable disease vectors from the `public_outbreaks` database and query live immunization sessions from the CoWIN public calendar API by pincode.
   * Pushes are rate-limited with programmatic delays to prevent API throttling and spam flags.

---

## 7. Hardware & Software Requirements

### **Software Specifications:**
* **Operating System:** Linux (Ubuntu 22.04 LTS / Debian 12) or Windows 10/11 (Development)
* **Backend Runtime:** Node.js (v18.x or v20.x LTS) with ES6 Module Support
* **Web Framework:** Express.js (`v5.x`) with `body-parser`
* **Database & Auth:** Supabase PostgreSQL instance with Row Level Security (RLS)
* **AI / NLP Services:**
  * Meta WhatsApp Business Cloud API (`v20.0` / `v23.0`)
  * Perplexity AI API (`sonar` reasoning & vision models)
  * Rasa Open Source NLU (Intent classification & conversational entities)
  * IndicTrans2 / Neural Machine Translation API
* **Geospatial Services:** OpenCage Reverse Geocoding REST API
* **Public Health Data Sources:** National Health Portal / CoWIN Public API (`cdn-api.co-vin.in`)
* **Development & Tunneling:** Postman, Ngrok / Cloudflare Tunnel, Git, Visual Studio Code

### **Hardware Requirements:**
* **Development / Host Server:**
  * Processor: 64-bit Multi-core Intel Core i5/AMD Ryzen 5 or Cloud vCPU (minimum 2 Cores)
  * RAM: Minimum 4 GB (8 GB recommended if running local Rasa container)
  * Storage: Minimum 20 GB SSD
* **Client / End-User Device:**
  * Any standard smartphone or smart feature phone (e.g., JioPhone) capable of running WhatsApp Messenger.
  * Active mobile internet connection (2G, 3G, 4G, or 5G).

---

## 8. Database Design & Data Models

The system employs PostgreSQL hosted on Supabase, structured around three core relational entities:

### 1. `users` Entity
Maintains user profiles, localization preferences, and onboarding states:
* `id`: UUID (Primary Key, default: `uuid_generate_v4()`)
* `phone_number`: VARCHAR(20) (Unique, Not Null, Indexed)
* `full_name`: VARCHAR(100) (Nullable)
* `age`: INTEGER (Nullable)
* `gender`: VARCHAR(15) (`'Male'`, `'Female'`, `'Other'`)
* `native_language`: VARCHAR(10) (ISO Language Code: `'en'`, `'hi'`, `'bn'`, `'te'`, etc.)
* `onboarding_step`: VARCHAR(20) (`'start'`, `'language'`, `'name'`, `'age'`, `'location'`, `'conditions'`, `'consent'`, `'done'`)
* `latitude` / `longitude`: NUMERIC(10, 7)
* `pincode`: VARCHAR(10)
* `district` / `city` / `state`: VARCHAR(100)
* `chronic_conditions`: TEXT[] (Array of known illnesses, e.g., `{"Diabetes", "Hypertension"}`)
* `consent`: BOOLEAN (Explicit opt-in to medical data storage)
* `verified`: BOOLEAN (Access flag)
* `pending_media_id`: VARCHAR(100) (Stores temporary WhatsApp Media ID awaiting user description)
* `created_at` / `last_active`: TIMESTAMPTZ

### 2. `chat_history` Entity
Tracks interaction history for clinical continuity and research audit:
* `id`: UUID (Primary Key)
* `user_id`: UUID (Foreign Key referencing `users(id)` ON DELETE CASCADE)
* `message_in`: TEXT (Raw patient query)
* `message_out`: TEXT (AI generated clinical triage response)
* `created_at`: TIMESTAMPTZ

### 3. `public_outbreaks` Entity
Repository for real-time epidemic surveillance data:
* `id`: UUID (Primary Key)
* `state`: VARCHAR(100) (Target state, e.g., `'Punjab'`, `'Maharashtra'`)
* `district`: VARCHAR(100) (Local cluster origin)
* `disease`: VARCHAR(100) (e.g., `'Dengue'`, `'H1N1'`, `'Malaria'`)
* `cases`: INTEGER (Reported active case count)
* `status`: VARCHAR(50) (`'Active'`, `'Contained'`, `'Ended'`)
* `reported_date`: DATE

---

## 9. Implementation Modules & Work Breakdown

```
+-----------------------------------------------------------------------------------------+
|                                  PROJECT WORK BREAKDOWN                                 |
+-------------------+-----------------------------------+---------------------------------+
| Module Code       | Module Name                       | Description & Key Deliverables  |
+-------------------+-----------------------------------+---------------------------------+
| MODULE 1          | WhatsApp API & Ingress Gateway    | Webhook validation, Meta Graph  |
|                   |                                   | API integration, error logging. |
|                   |                                   |                                 |
| MODULE 2          | Onboarding State Machine & I18N   | Multilingual interactive flow,  |
|                   |                                   | 9-language translation dicts.   |
|                   |                                   |                                 |
| MODULE 3          | Geospatial Resolution Engine      | OpenCage geocoding, boundary    |
|                   |                                   | mapping, pincode extraction.    |
|                   |                                   |                                 |
| MODULE 4          | Hybrid NLP & Intent Router        | Rasa NLU intent pipeline, FAQ   |
|                   |                                   | handling, LLM prompt dispatch.  |
|                   |                                   |                                 |
| MODULE 5          | Multimodal Clinical Reasoner      | Perplexity Sonar / Vision, safe |
|                   |                                   | triage formats & disclaimers.   |
|                   |                                   |                                 |
| MODULE 6          | Epidemic & Vaccine Push Daemon    | Outbreak broadcast, CoWIN API   |
|                   |                                   | fetch, rate-limited queuing.    |
|                   |                                   |                                 |
| MODULE 7          | Security, Privacy & Evaluation    | Data protection, signature auth |
|                   |                                   | audit, user profile purge.      |
+-------------------+-----------------------------------+---------------------------------+
```

---

## 10. Feasibility Analysis

1. **Technical Feasibility:**
   * The Meta WhatsApp Business Cloud API provides official, high-throughput delivery with direct webhook callbacks.
   * State-of-the-art LLMs (such as Perplexity Sonar) accept multimodal inputs and system instructions, guaranteeing consistent formatting.
   * Supabase provides a managed, serverless PostgreSQL database with automated backups and sub-millisecond query latency.
2. **Operational Feasibility:**
   * WhatsApp has over 500 million active users in India across all age groups and demographics.
   * Using interactive list pickers and buttons reduces text typing to near-zero during registration, making the system accessible even to users with basic digital literacy.
3. **Economic Feasibility:**
   * Utilizes open-source development frameworks (Node.js, Express, Rasa NLU).
   * Low computational footprint: Core webhook logic runs on micro/hobby cloud tiers, scaling cost-effectively.

---

## 11. Project Plan & Implementation Timeline (Gantt Chart Representation)

The project is structured across a standard **16-Week Academic Semester Schedule**:

```
+----+------------------------------------+---+---+---+---+---+---+---+---+---+----+----+----+----+----+----+----+
| S.No| Task / Milestone Description       | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 |
+----+------------------------------------+---+---+---+---+---+---+---+---+---+----+----+----+----+----+----+----+
| 1. | Literature Survey & Problem Def.   | X | X |   |   |   |   |   |   |   |    |    |    |    |    |    |    |
| 2. | Cloud API & Supabase Architecture  |   | X | X |   |   |   |   |   |   |    |    |    |    |    |    |    |
| 3. | Onboarding FSM & Language Dictionaries | | X | X | X |   |   |   |   |   |    |    |    |    |    |    |
| 4. | OpenCage Geocoding Integration     |   |   |   | X | X |   |   |   |   |    |    |    |    |    |    |    |
| 5. | Mid-Term Progress Evaluation       |   |   |   |   |   |   |   | X |   |    |    |    |    |    |    |    |
| 6. | Multimodal Vision & LLM Triage     |   |   |   |   |   | X | X | X | X |    |    |    |    |    |    |    |
| 7. | Rasa NLU & Indic Language Pipeline |   |   |   |   |   |   | X | X | X | X  |    |    |    |    |    |    |
| 8. | Outbreak & CoWIN Automation Push   |   |   |   |   |   |   |   |   | X | X  | X  |    |    |    |    |    |
| 9. | Security, Privacy & Error Audit    |   |   |   |   |   |   |   |   |   |    | X  | X  |    |    |    |    |
| 10.| User Testing & Clinical Validation |   |   |   |   |   |   |   |   |   |    |    | X  | X  | X  |    |    |
| 11.| Final Documentation & Defense      |   |   |   |   |   |   |   |   |   |    |    |    |    | X  | X  | X  |
+----+------------------------------------+---+---+---+---+---+---+---+---+---+----+----+----+----+----+----+----+
```

---

## 12. Expected Outcomes & Deliverables

1. **Working Software System:** Fully functional WhatsApp chatbot capable of handling end-to-end patient onboarding, text and visual query processing, and proactive alerting.
2. **Multilingual Interactive Flow:** Seamless language switching supporting 9 major Indian languages with zero translation latency for system prompts.
3. **Structured Clinical Guidance:** Contextual, safety-bounded triage responses complete with urgency indicator (Low/Medium/High/Critical) and medical disclaimers.
4. **Automated Epidemic Alerting Engine:** Working background service alerting citizens to localized disease vectors and vaccination schedules based on real-time location.
5. **Technical Documentation:** Comprehensive Project Report, System Architecture Specifications, API Documentation, and Source Code Repository.

---

## 13. Future Scope & Potential Enhancements

1. **Ayushman Bharat Digital Mission (ABDM) Integration:** Linking patient ABHA (Ayushman Bharat Health Account) IDs to retrieve and update official medical records with government compliance.
2. **Vernacular Voice Interface (Speech-to-Text / Text-to-Speech):** Integration of Bhashini or OpenAI Whisper to enable illiterate rural patients to send voice notes and receive audio guidance in regional dialects.
3. **Teleconsultation Escalation:** Automatic routing of high/critical urgency triage cases to verified on-call medical officers or Community Health Centers (CHCs).
4. **Edge / SMS Fallback:** Providing a two-way SMS fallback mechanism via GSM gateways for regions experiencing mobile data outages.

---

## 14. References & Bibliography

1. World Health Organization (WHO), *"Global Strategy on Digital Health 2020–2025"*, World Health Organization Guidelines, Geneva, 2021.
2. National Health Authority (NHA), Government of India, *"Ayushman Bharat Digital Mission (ABDM) Architecture Document"*, Ministry of Health and Family Welfare, 2022.
3. Meta for Developers, *"WhatsApp Business Platform: Cloud API Documentation"*, Meta Platforms Inc., 2024. [Online: https://developers.facebook.com/docs/whatsapp/cloud-api]
4. Gala, J., et al., *"IndicTrans2: Towards High-Quality and Accessible Machine Translation for Indian Languages"*, Transactions on Machine Learning Research (TMLR), 2023.
5. CoWIN Developer Portal, *"CoWIN Public APIs for Vaccination Appointments"*, Ministry of Health and Family Welfare (MoHFW), Government of India, 2024.
6. OpenCage Data Ltd., *"OpenCage Geocoding API Technical Documentation"*, 2024.
7. Bocklisch, T., et al., *"Rasa: Open Source Language Understanding and Dialogue Management"*, arXiv preprint arXiv:1712.05181, 2017.
8. Perplexity AI, *"Perplexity Sonar & Multimodal API Reference"*, 2024.
