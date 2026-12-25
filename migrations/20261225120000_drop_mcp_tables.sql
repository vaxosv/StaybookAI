-- Removes the MCP tables after the MCP integration was rolled back.
-- Nothing in the application reads or writes these tables anymore.
DROP TABLE IF EXISTS public.staybook_idempotency;
DROP TABLE IF EXISTS public.staybook_mcp_connections;
