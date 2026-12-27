-- Owner account email state and hashed one-time verification tokens.
ALTER TABLE public.staybook_users
  ADD COLUMN email text,
  ADD COLUMN email_verified_at bigint;

CREATE TABLE public.staybook_email_verifications (
  token_hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.staybook_users(id) ON DELETE CASCADE,
  email text NOT NULL,
  created_at bigint NOT NULL,
  expires_at bigint NOT NULL,
  consumed_at bigint
);
CREATE INDEX staybook_email_verifications_user ON public.staybook_email_verifications(user_id, created_at);
ALTER TABLE public.staybook_email_verifications ENABLE ROW LEVEL SECURITY;
