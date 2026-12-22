-- Operator resets affect only personal usage. Retain global counts and billing history.
ALTER TABLE public.staybook_ai_requests
  ADD COLUMN owner_quota_exempt boolean NOT NULL DEFAULT false;
