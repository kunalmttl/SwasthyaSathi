-- ===================================================================
-- SwasthyaSathi Supabase (PostgreSQL) Database Schema
-- Designed for backend access via SUPABASE_SERVICE_ROLE_KEY with RLS
-- enabled on all public tables to block unauthorized Data API access.
-- ===================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users table: stores profiles, onboarding state, location, and preferences
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_number TEXT UNIQUE NOT NULL,
  onboarding_step TEXT DEFAULT 'start',
  preferred_channel TEXT DEFAULT 'whatsapp',
  native_language TEXT,
  full_name TEXT,
  age INTEGER CHECK (age IS NULL OR (age > 0 AND age <= 120)),
  gender TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  pincode TEXT,
  district TEXT,
  subdistrict TEXT,
  city TEXT,
  state TEXT,
  chronic_conditions TEXT[] DEFAULT '{}',
  consent BOOLEAN,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  pending_media_id TEXT,
  height_cm DOUBLE PRECISION,
  weight_kg DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Partial indexes matching outbreak.js (.not('state', 'is', null)) and vaccination.js (.not('pincode', 'is', null))
CREATE INDEX IF NOT EXISTS idx_users_state_partial
  ON public.users (state)
  WHERE state IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_pincode_partial
  ON public.users (pincode)
  WHERE pincode IS NOT NULL;

-- 2. Chat history table: logs patient queries and AI responses (when consent is given)
CREATE TABLE IF NOT EXISTS public.chat_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  message_in TEXT NOT NULL,
  message_out TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_history_user_id
  ON public.chat_history (user_id, created_at DESC);

-- 3. Public outbreaks table: stores state/district disease surveillance alerts
CREATE TABLE IF NOT EXISTS public.public_outbreaks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  state TEXT NOT NULL,
  district TEXT NOT NULL,
  disease TEXT NOT NULL,
  cases INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active',
  reported_date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Partial index matching outbreak.js (.eq('state', state).neq('status', 'Ended'))
CREATE INDEX IF NOT EXISTS idx_public_outbreaks_active_state
  ON public.public_outbreaks (state)
  WHERE status <> 'Ended';

-- Enforce Row Level Security on all tables in the exposed public schema
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_outbreaks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.users FROM anon, authenticated;
REVOKE ALL ON public.chat_history FROM anon, authenticated;
REVOKE ALL ON public.public_outbreaks FROM anon, authenticated;
