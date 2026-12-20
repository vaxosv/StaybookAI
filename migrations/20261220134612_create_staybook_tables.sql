-- Staybook's API uses server-side database access and enforces ownership.
-- No browser-facing grants are made: Firebase identities are not Amplify identities.
CREATE TABLE public.staybook_users (
  id text PRIMARY KEY, name text NOT NULL, last_login bigint NOT NULL
);
CREATE TABLE public.staybook_subscriptions (
  user_id text PRIMARY KEY REFERENCES public.staybook_users(id) ON DELETE CASCADE,
  plan text NOT NULL DEFAULT 'free' CHECK (length(trim(plan)) > 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'canceled', 'expired')),
  period_end bigint, updated_at bigint NOT NULL
);
CREATE TABLE public.staybook_settings (name text PRIMARY KEY, value text NOT NULL);
CREATE TABLE public.staybook_properties (
  id text PRIMARY KEY, owner text NOT NULL, name text NOT NULL, address text NOT NULL,
  notes text NOT NULL, archived boolean NOT NULL DEFAULT false
);
CREATE INDEX staybook_properties_owner ON public.staybook_properties(owner);
CREATE TABLE public.staybook_reservations (
  id text PRIMARY KEY, owner text NOT NULL, property_id text NOT NULL,
  guest text NOT NULL, contact text NOT NULL, check_in date NOT NULL, check_out date NOT NULL,
  price_cents bigint NOT NULL CHECK (price_cents >= 0),
  payment_status text NOT NULL CHECK (payment_status IN ('unpaid','partial','paid')),
  notes text NOT NULL, canceled boolean NOT NULL DEFAULT false, CHECK (check_out > check_in)
);
CREATE INDEX staybook_reservations_owner ON public.staybook_reservations(owner, property_id, check_in, check_out);
CREATE TABLE public.staybook_payments (
  id text PRIMARY KEY, owner text NOT NULL, booking_id text NOT NULL, date date NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0)
);
CREATE INDEX staybook_payments_owner ON public.staybook_payments(owner, booking_id);
CREATE TABLE public.staybook_expenses (
  id text PRIMARY KEY, owner text NOT NULL, property_id text, description text NOT NULL,
  date date NOT NULL, amount_cents bigint NOT NULL CHECK (amount_cents >= 0)
);
CREATE INDEX staybook_expenses_owner ON public.staybook_expenses(owner, property_id);
CREATE TABLE public.staybook_sessions (
  sid varchar PRIMARY KEY, sess json NOT NULL, expire timestamptz NOT NULL
);
CREATE INDEX staybook_sessions_expire ON public.staybook_sessions(expire);
CREATE TABLE public.staybook_revoked_sessions (
  sid varchar PRIMARY KEY, expires timestamptz NOT NULL
);
CREATE INDEX staybook_revoked_sessions_expires ON public.staybook_revoked_sessions(expires);
CREATE TABLE public.staybook_analysis_locks (
  sid varchar PRIMARY KEY REFERENCES public.staybook_sessions(sid) ON DELETE CASCADE,
  lease text, until_ms bigint NOT NULL DEFAULT 0, starts bigint[] NOT NULL DEFAULT '{}'
);
ALTER TABLE public.staybook_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staybook_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staybook_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staybook_properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staybook_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staybook_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staybook_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staybook_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staybook_revoked_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staybook_analysis_locks ENABLE ROW LEVEL SECURITY;
