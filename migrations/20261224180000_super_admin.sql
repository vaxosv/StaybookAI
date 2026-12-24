-- Super admins are stored in the database only and are exempt from AI usage limits.
CREATE TABLE public.staybook_superusers (
  user_id text PRIMARY KEY REFERENCES public.staybook_users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.staybook_superusers ENABLE ROW LEVEL SECURITY;
