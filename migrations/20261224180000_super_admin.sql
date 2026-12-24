-- Super admins are stored in the database only and are exempt from AI usage limits.
CREATE TABLE public.staybook_superusers (
  user_id text PRIMARY KEY REFERENCES public.staybook_users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.staybook_superusers ENABLE ROW LEVEL SECURITY;
INSERT INTO public.staybook_superusers(user_id)
SELECT 'google:111473637982074175661'
WHERE EXISTS (
  SELECT 1 FROM public.staybook_users WHERE id = 'google:111473637982074175661'
)
ON CONFLICT (user_id) DO NOTHING;
