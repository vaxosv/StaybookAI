-- Existing orders are sandbox orders priced at USD 1.00.
ALTER TABLE public.staybook_paypal_sandbox_orders
  ADD COLUMN payment_mode text NOT NULL DEFAULT 'sandbox',
  ADD COLUMN amount_value text NOT NULL DEFAULT '1.00',
  ADD COLUMN currency_code text NOT NULL DEFAULT 'USD',
  ADD CONSTRAINT staybook_paypal_order_mode CHECK (payment_mode IN ('sandbox', 'live'));
