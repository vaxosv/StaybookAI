-- Only the Staybook backend accesses this table using its server connection.
CREATE TABLE public.staybook_paypal_sandbox_orders (
  order_id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.staybook_users(id) ON DELETE CASCADE,
  capture_id text UNIQUE
);
ALTER TABLE public.staybook_paypal_sandbox_orders ENABLE ROW LEVEL SECURITY;
