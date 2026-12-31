-- ==============================================================================
-- Storefront Ops: 00010_security_hardening.sql
-- Pin deterministic search_path on Postgres functions & remove duplicate indexes
-- ==============================================================================

-- Fix Supabase advisor: 0011_function_search_path_mutable
ALTER FUNCTION public.adjust_stock(UUID, UUID, UUID, INT, VARCHAR, VARCHAR, VARCHAR, UUID)
    SET search_path = public, pg_temp;

ALTER FUNCTION public.reserve_stock(UUID, UUID, UUID, INT)
    SET search_path = public, pg_temp;

ALTER FUNCTION public.transition_order(UUID, UUID, order_status, UUID, TEXT)
    SET search_path = public, pg_temp;

ALTER FUNCTION public.is_member(UUID)
    SET search_path = public, pg_temp;

ALTER FUNCTION public.get_user_role(UUID)
    SET search_path = public, pg_temp;

ALTER FUNCTION public.has_permission(UUID, VARCHAR, VARCHAR)
    SET search_path = public, pg_temp;

-- Fix Supabase advisor: 0009_duplicate_index (keep canonical 00006 indexes)
DROP INDEX IF EXISTS public.idx_inventory_levels_variant;
DROP INDEX IF EXISTS public.idx_inventory_movements_created;
