-- ==============================================================================
-- Storefront Ops: 00009_auth_token_revocation.sql
-- Phase 1 Expand Schema for Multi-Instance Token Revocation & OAuth Nonce Replay
-- ==============================================================================

CREATE TABLE IF NOT EXISTS revoked_tokens (
    jti VARCHAR(128) PRIMARY KEY,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS consumed_oauth_nonces (
    nonce VARCHAR(128) PRIMARY KEY,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE revoked_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE consumed_oauth_nonces ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_revoked_tokens_expires
ON revoked_tokens (expires_at);

CREATE INDEX IF NOT EXISTS idx_consumed_oauth_nonces_expires
ON consumed_oauth_nonces (expires_at);
