-- ==============================================================================
-- Storefront Ops: 00007_launch_and_channels.sql
-- Phase 1 Expand Schema for Multi-Marketplace Stores, Marketing Channels,
-- Auth Tokens, API Keys, Invitations, Financial Ledger & Snapshot State
-- ==============================================================================

-- 1. User password credentials for native email/password auth
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS password_hash TEXT;

-- 2. Multi-marketplace attributes for stores (Amazon, Flipkart, Meesho, Shopify, etc.)
ALTER TABLE stores
    ADD COLUMN IF NOT EXISTS store_url TEXT,
    ADD COLUMN IF NOT EXISTS shop_domain TEXT,
    ADD COLUMN IF NOT EXISTS seller_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS marketplace_region VARCHAR(120),
    ADD COLUMN IF NOT EXISTS api_key TEXT,
    ADD COLUMN IF NOT EXISTS orders_synced_count INTEGER NOT NULL DEFAULT 0;

-- 3. Campaign platform link
ALTER TABLE campaigns
    ADD COLUMN IF NOT EXISTS channel_platform VARCHAR(80);

-- 4. Marketing Channels (Meta, Google, Amazon Ads, Flipkart Ads, WhatsApp CRM, Klaviyo, GA4)
CREATE TABLE IF NOT EXISTS marketing_channels (
    id VARCHAR(128) PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    platform VARCHAR(80) NOT NULL,
    name VARCHAR(255) NOT NULL,
    account_id VARCHAR(255) NOT NULL,
    tracking_mode VARCHAR(120),
    api_token TEXT,
    utm_source VARCHAR(120) NOT NULL,
    utm_medium VARCHAR(120) NOT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'connected',
    ad_spend_synced_minor BIGINT NOT NULL DEFAULT 0,
    attributed_revenue_minor BIGINT NOT NULL DEFAULT 0,
    campaigns_count INTEGER NOT NULL DEFAULT 0,
    last_sync_at VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Persisted Tenant API Keys
CREATE TABLE IF NOT EXISTS api_keys (
    id VARCHAR(128) PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    key_prefix VARCHAR(32) NOT NULL,
    key_hash TEXT NOT NULL,
    scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Staff Invitations
CREATE TABLE IF NOT EXISTS invitations (
    id VARCHAR(128) PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    role user_role NOT NULL DEFAULT 'viewer',
    token_hash TEXT NOT NULL,
    invited_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    accepted_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Single-Use Password Reset Tokens
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id VARCHAR(128) PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Outbound Webhook Subscriptions
CREATE TABLE IF NOT EXISTS outbound_webhooks (
    id VARCHAR(128) PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    target_url TEXT NOT NULL,
    secret TEXT NOT NULL,
    events JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Double-Entry Ledger Transactions
CREATE TABLE IF NOT EXISTS ledger_transactions (
    id VARCHAR(128) PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    reference_type VARCHAR(64) NOT NULL,
    reference_id VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    entries_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Serverless Snapshot Store (Multi-Instance Sync Coordination)
CREATE TABLE IF NOT EXISTS storefront_state_snapshots (
    id TEXT PRIMARY KEY,
    state_json JSONB NOT NULL,
    version BIGINT NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Row-Level Security Enforcement on All New Tables
ALTER TABLE marketing_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbound_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE storefront_state_snapshots ENABLE ROW LEVEL SECURITY;

-- Tenant Policies
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'marketing_channels' AND policyname = 'marketing_channels_tenant_isolation') THEN
        CREATE POLICY "marketing_channels_tenant_isolation" ON marketing_channels
            FOR ALL USING (is_member(organization_id));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'api_keys' AND policyname = 'api_keys_tenant_isolation') THEN
        CREATE POLICY "api_keys_tenant_isolation" ON api_keys
            FOR ALL USING (is_member(organization_id));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'invitations' AND policyname = 'invitations_tenant_isolation') THEN
        CREATE POLICY "invitations_tenant_isolation" ON invitations
            FOR ALL USING (is_member(organization_id));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'outbound_webhooks' AND policyname = 'outbound_webhooks_tenant_isolation') THEN
        CREATE POLICY "outbound_webhooks_tenant_isolation" ON outbound_webhooks
            FOR ALL USING (is_member(organization_id));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ledger_transactions' AND policyname = 'ledger_transactions_tenant_isolation') THEN
        CREATE POLICY "ledger_transactions_tenant_isolation" ON ledger_transactions
            FOR ALL USING (is_member(organization_id));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_marketing_channels_org ON marketing_channels (organization_id, platform);
CREATE INDEX IF NOT EXISTS idx_stores_org_seller ON stores (organization_id, seller_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_org_prefix ON api_keys (organization_id, key_prefix);
