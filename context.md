# SwasthyaSathi - AI-Driven Public Health Chatbot

## Overview
SwasthyaSathi is an AI-powered WhatsApp chatbot designed to democratize healthcare access across rural India. The project was built for Smart India Hackathon 2025 by Team Null & Void Inc.

## Key Features
- Multilingual onboarding using IndicTrans2
- Hybrid intent recognition (Rasa + Node.js)
- Medical and vision AI for symptom/image analysis
- Proactive health alerts for outbreaks and vaccinations
- Scalable user database with Supabase
- WhatsApp Cloud API integration
- Smart location detection
- Safety-first design for emergency routing

## Tech Stack
- **Framework**: Node.js with Express.js
- **Database**: Supabase (PostgreSQL)
- **AI & NLP**: Rasa NLU, Perplexity API, IndicTrans2
- **Image Handling**: WhatsApp Media API + AI Vision Model
- **Automation**: Node.js Cron Jobs
- **Integration**: WhatsApp Cloud API
- **Environment Management**: `.env` variables

## Directory Structure
```
SwasthyaSathi/
│
├── index.js               # Main server entry point
├── chat.js                # WhatsApp message handling logic
├── onboarding.js          # Multilingual user registration flow
├── outbreak.js            # Outbreak data fetch & alert script
├── vaccination.js         # Vaccination drive alert script
├── services.js            # Helper functions / external API calls
├── supabaseClient.js      # Database connection & queries
├── db.js                  # (Optional) Database utilities
├── .env                   # Local environment variables (ignored)
├── .gitignore             # Ignore sensitive files like .env
└── package.json           # Project metadata & dependencies
```

## Setup Instructions
1. Clone the repository
2. Create `.env` file with required variables
3. Install dependencies with `npm install`
4. Run development server with `npm run dev`
5. Run alert scripts optionally with `node vaccination.js` and `node outbreak.js`

## Current Status
The repository contains the core chatbot functionality with multilingual support, AI-powered health analysis, and proactive alert systems. The codebase is structured for modularity and scalability.