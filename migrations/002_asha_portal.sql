BEGIN;
CREATE TABLE IF NOT EXISTS public.asha_workers (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  pincodes text[] NOT NULL,
  enabled boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS asha_workers_pincodes ON public.asha_workers USING gin(pincodes) WHERE enabled;

CREATE TABLE IF NOT EXISTS public.asha_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  pincode text NOT NULL,
  worker_id uuid REFERENCES public.asha_workers(id),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','active','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_inbound timestamptz NOT NULL,
  closed_at timestamptz,
  outcome text
);
CREATE UNIQUE INDEX IF NOT EXISTS asha_one_open_case ON public.asha_cases(user_id) WHERE status <> 'closed';
CREATE INDEX IF NOT EXISTS asha_area_queue ON public.asha_cases(pincode,status,created_at);
CREATE INDEX IF NOT EXISTS asha_worker_cases ON public.asha_cases(worker_id,created_at DESC) WHERE worker_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.asha_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.asha_cases(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('resident','worker','system')),
  worker_id uuid REFERENCES public.asha_workers(id),
  body text NOT NULL,
  media_id text,
  media_kind text CHECK (media_kind IN ('audio','image','application')),
  wamid text UNIQUE,
  request_id uuid UNIQUE,
  delivery text NOT NULL DEFAULT 'received',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS asha_case_messages ON public.asha_messages(case_id,created_at,id);
CREATE INDEX IF NOT EXISTS asha_messages_worker ON public.asha_messages(worker_id) WHERE worker_id IS NOT NULL;

ALTER TABLE public.asha_workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asha_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asha_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.asha_workers,public.asha_cases,public.asha_messages FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.asha_workers,public.asha_cases,public.asha_messages TO service_role;

CREATE OR REPLACE FUNCTION public.asha_inbound(
  phone text, message_id text, message_body text, media text, kind text, sent_at timestamptz, command text
) RETURNS text LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  person public.users%ROWTYPE;
  ticket public.asha_cases%ROWTYPE;
  clean_wamid text := NULLIF(btrim(message_id), '');
  clean_media text := NULLIF(btrim(media), '');
  clean_kind text := NULLIF(btrim(kind), '');
  safe_body text := COALESCE(NULLIF(btrim(message_body), ''), '[message]');
BEGIN
  IF clean_wamid IS NOT NULL AND EXISTS (SELECT 1 FROM public.asha_messages WHERE wamid = clean_wamid) THEN
    RETURN 'handled';
  END IF;
  IF command = 'erase' THEN RETURN 'bot'; END IF;
  SELECT * INTO person FROM public.users WHERE phone_number = phone FOR UPDATE;
  IF NOT FOUND THEN
    RETURN CASE WHEN command IN ('help','consent') THEN 'location' ELSE 'bot' END;
  END IF;
  SELECT * INTO ticket FROM public.asha_cases WHERE user_id = person.id AND status <> 'closed' FOR UPDATE;
  IF ticket.id IS NULL THEN
    IF command NOT IN ('help','consent') THEN RETURN 'bot'; END IF;
    IF person.pincode IS NULL OR person.pincode !~ '^[1-9][0-9]{5}$' THEN RETURN 'location'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.asha_workers WHERE enabled AND person.pincode = ANY(pincodes)) THEN RETURN 'unavailable'; END IF;
    IF command = 'help' THEN RETURN 'consent'; END IF;
    INSERT INTO public.asha_cases(user_id,pincode,last_inbound) VALUES (person.id,person.pincode,sent_at) RETURNING * INTO ticket;
    INSERT INTO public.asha_messages(case_id,sender,body,wamid)
      VALUES (ticket.id,'system','Resident consented to share messages in this case.',clean_wamid);
    RETURN 'queued';
  END IF;
  IF command = 'leave' THEN
    UPDATE public.asha_cases SET status='closed',closed_at=now(),outcome='Resident returned to bot' WHERE id=ticket.id;
    INSERT INTO public.asha_messages(case_id,sender,body,wamid)
      VALUES (ticket.id,'system','Resident returned to the bot.',clean_wamid);
    RETURN 'left';
  END IF;
  UPDATE public.asha_cases SET last_inbound=greatest(last_inbound,sent_at) WHERE id=ticket.id;
  IF command IN ('help','consent') THEN
    INSERT INTO public.asha_messages(case_id,sender,body,wamid)
      VALUES (ticket.id,'resident',safe_body,clean_wamid);
    RETURN CASE WHEN ticket.status = 'waiting' THEN 'already_waiting' ELSE 'already_active' END;
  END IF;
  INSERT INTO public.asha_messages(case_id,sender,body,media_id,media_kind,wamid)
    VALUES (ticket.id,'resident',safe_body,clean_media,clean_kind,clean_wamid);
  RETURN 'handled';
END;
$$;

CREATE OR REPLACE FUNCTION public.asha_action(
  actor uuid, ticket_id uuid, action text, content text, request_key uuid
) RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  worker public.asha_workers%ROWTYPE;
  ticket public.asha_cases%ROWTYPE;
  existing_case uuid;
  existing_actor uuid;
  entry uuid;
  phone text;
  within_window boolean;
BEGIN
  SELECT * INTO worker FROM public.asha_workers WHERE id=actor AND enabled;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','forbidden'); END IF;
  IF action NOT IN ('claim','reply','close') THEN RETURN jsonb_build_object('error','invalid'); END IF;
  SELECT * INTO ticket FROM public.asha_cases WHERE id=ticket_id FOR UPDATE;
  IF NOT FOUND OR NOT (ticket.pincode=ANY(worker.pincodes)) THEN RETURN jsonb_build_object('error','missing'); END IF;

  SELECT case_id, worker_id INTO existing_case, existing_actor
    FROM public.asha_messages WHERE request_id = request_key;
  IF FOUND THEN
    IF existing_case = ticket_id AND existing_actor = actor THEN
      RETURN jsonb_build_object('entry',NULL,'send',false);
    END IF;
    RETURN jsonb_build_object('error','conflict');
  END IF;

  IF action='claim' THEN
    IF ticket.status <> 'waiting' THEN RETURN jsonb_build_object('error','conflict'); END IF;
  ELSIF ticket.worker_id IS DISTINCT FROM actor OR ticket.status <> 'active' THEN
    RETURN jsonb_build_object('error','conflict');
  END IF;

  within_window := ticket.last_inbound > now() - interval '23 hours 55 minutes';
  IF action='reply' AND NOT within_window THEN
    RETURN jsonb_build_object('error','window');
  END IF;

  IF action='claim' THEN
    UPDATE public.asha_cases SET worker_id=actor,status='active' WHERE id=ticket_id;
    content := worker.display_name || ' (ASHA worker) has joined your chat.';
  ELSIF action='close' THEN
    UPDATE public.asha_cases SET status='closed',closed_at=now(),outcome=content WHERE id=ticket_id;
    content := 'The ASHA worker has closed this case (' || content || '). SwasthyaSathi is available for general health questions.';
  END IF;

  INSERT INTO public.asha_messages(case_id,sender,worker_id,body,request_id,delivery)
    VALUES (ticket_id,CASE WHEN action='reply' THEN 'worker' ELSE 'system' END,actor,content,request_key,
    CASE WHEN within_window THEN 'pending' ELSE 'skipped' END)
    ON CONFLICT (request_id) DO NOTHING RETURNING id INTO entry;
  SELECT phone_number INTO phone FROM public.users WHERE id=ticket.user_id;
  RETURN jsonb_build_object('entry',entry,'phone',phone,'body',content,'worker',worker.display_name,
    'send',within_window);
END;
$$;
REVOKE ALL ON FUNCTION public.asha_inbound(text,text,text,text,text,timestamptz,text),
  public.asha_action(uuid,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.asha_inbound(text,text,text,text,text,timestamptz,text),
  public.asha_action(uuid,uuid,text,text,uuid) TO service_role;
COMMIT;
