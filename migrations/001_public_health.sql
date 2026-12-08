BEGIN;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS health_alerts_opt_in boolean NOT NULL DEFAULT false;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS health_last_inbound_at timestamptz;

CREATE TABLE IF NOT EXISTS public.health_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('session', 'outbreak')),
  pincode text,
  state text NOT NULL,
  district text NOT NULL,
  event_date date NOT NULL,
  venue text,
  action text,
  source_url text,
  revision integer NOT NULL DEFAULT 1,
  CHECK ((kind = 'session' AND pincode IS NOT NULL AND venue IS NOT NULL)
    OR (kind = 'outbreak' AND action IS NOT NULL AND source_url IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS health_notices_lookup
  ON public.health_notices (kind, pincode, event_date);

CREATE OR REPLACE FUNCTION public.revise_health_notice() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW IS DISTINCT FROM OLD THEN
    NEW.revision := OLD.revision + 1;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS revise_health_notice ON public.health_notices;
CREATE TRIGGER revise_health_notice BEFORE UPDATE ON public.health_notices
  FOR EACH ROW EXECUTE FUNCTION public.revise_health_notice();

CREATE TABLE IF NOT EXISTS public.health_notice_deliveries (
  notice_id uuid NOT NULL REFERENCES public.health_notices(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  revision integer NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent')),
  message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notice_id, user_id, revision)
);
ALTER TABLE public.health_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_notice_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.health_notices, public.health_notice_deliveries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.health_notices, public.health_notice_deliveries TO service_role;
COMMIT;
