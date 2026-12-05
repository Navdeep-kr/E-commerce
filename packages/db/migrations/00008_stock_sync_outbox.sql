-- ==============================================================================
-- Storefront Ops: 00008_stock_sync_outbox.sql
-- Phase 1 Expand Schema for Omnichannel Stock Broadcast & Oversell Protection
-- ==============================================================================

ALTER TABLE stores
    ADD COLUMN IF NOT EXISTS stock_sync_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS safety_buffer INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS stock_sync_events (
    id VARCHAR(128) PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    store_id VARCHAR(128) NOT NULL,
    store_name VARCHAR(255) NOT NULL,
    platform VARCHAR(80) NOT NULL,
    protocol VARCHAR(120) NOT NULL,
    sku VARCHAR(120) NOT NULL,
    warehouse_available INTEGER NOT NULL,
    safety_buffer INTEGER NOT NULL DEFAULT 0,
    pushed_quantity INTEGER NOT NULL,
    trigger_source VARCHAR(255) NOT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'synced',
    attempt_count INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    synced_at TIMESTAMPTZ
);

ALTER TABLE stock_sync_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'stock_sync_events' AND policyname = 'stock_sync_events_tenant_isolation') THEN
        CREATE POLICY "stock_sync_events_tenant_isolation" ON stock_sync_events
            FOR ALL USING (is_member(organization_id));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_stock_sync_events_org_created
ON stock_sync_events (organization_id, created_at DESC);
