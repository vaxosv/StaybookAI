-- Shared AI accounting is server-only. Existing booking tables remain unchanged.
CREATE TABLE public.staybook_ai_requests (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL REFERENCES public.staybook_users(id),
  idempotency_key uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL CHECK (status IN ('reserved','sent','succeeded','failed','canceled','unknown')),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX staybook_ai_requests_owner_created ON public.staybook_ai_requests(owner_id, created_at);
CREATE TABLE public.staybook_ai_generations (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES public.staybook_ai_requests(id),
  owner_id text NOT NULL REFERENCES public.staybook_users(id),
  requested_model text NOT NULL,
  actual_model text,
  provider_generation_id text UNIQUE,
  status text NOT NULL CHECK (status IN ('reserved','sent','succeeded','failed','canceled','unknown')),
  input_tokens bigint CHECK (input_tokens >= 0),
  output_tokens bigint CHECK (output_tokens >= 0),
  total_tokens bigint CHECK (total_tokens >= 0),
  cost numeric CHECK (cost >= 0),
  error_category text,
  reconciliation_attempts integer NOT NULL DEFAULT 0,
  reconcile_after timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX staybook_ai_generations_owner_created ON public.staybook_ai_generations(owner_id, created_at);
ALTER TABLE public.staybook_ai_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staybook_ai_generations ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.staybook_ai_control (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT true
);
INSERT INTO public.staybook_ai_control(id, enabled) VALUES(true, true);
ALTER TABLE public.staybook_ai_control ENABLE ROW LEVEL SECURITY;
