-- MCP connection tokens are stored as SHA-256 hashes; the raw token is shown once.
CREATE TABLE public.staybook_mcp_connections (
  connection_id uuid PRIMARY KEY,
  owner_id text NOT NULL REFERENCES public.staybook_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX staybook_mcp_one_active_connection ON public.staybook_mcp_connections(owner_id) WHERE revoked_at IS NULL;
ALTER TABLE public.staybook_mcp_connections ENABLE ROW LEVEL SECURITY;
-- Create and record tools store their result here so a retried request returns the same answer.
CREATE TABLE public.staybook_idempotency (
  owner_id text NOT NULL REFERENCES public.staybook_users(id) ON DELETE CASCADE,
  tool text NOT NULL,
  idempotency_key text NOT NULL,
  args_hash text NOT NULL,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, tool, idempotency_key)
);
ALTER TABLE public.staybook_idempotency ENABLE ROW LEVEL SECURITY;
