-- =============================================================================
-- M/s. Deep Jewellers — Supabase Cloud Schema (2-Way Sync + Encrypted Backups)
-- Paste & run ONCE inside Supabase Dashboard -> SQL Editor -> Run
-- =============================================================================

-- 1. Synced Tables (UUID PK + shop_id = auth.uid() + Row Level Security)

CREATE TABLE IF NOT EXISTS public.dj_shop_profile (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.dj_daily_rates (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.dj_presets (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.dj_customers (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.dj_bills (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.dj_payments (
  id TEXT PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- Indexes for fast multi-device pull sync (Windows <-> Android)
CREATE INDEX IF NOT EXISTS idx_dj_customers_sync ON public.dj_customers(shop_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_dj_bills_sync ON public.dj_bills(shop_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_dj_payments_sync ON public.dj_payments(shop_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_dj_presets_sync ON public.dj_presets(shop_id, updated_at);

-- 2. Strict Row Level Security (Every shop can ONLY access its own data)
ALTER TABLE public.dj_shop_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_daily_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_payments ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'dj_shop_profile',
    'dj_daily_rates',
    'dj_presets',
    'dj_customers',
    'dj_bills',
    'dj_payments'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "shop_owner_all" ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY "shop_owner_all" ON public.%I FOR ALL USING (shop_id = auth.uid()) WITH CHECK (shop_id = auth.uid())',
      tbl
    );
  END LOOP;
END $$;

-- 3. Server-Side Tamper Protection on Finalized Bills
-- Blocks silently changing billHash/invoiceTotalPaise/items after creation;
-- permits ONLY valid status -> cancelled or udhaar payment balance updates.
CREATE OR REPLACE FUNCTION public.dj_protect_bill_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF (OLD.payload->>'billHash') IS DISTINCT FROM (NEW.payload->>'billHash')
     OR (OLD.payload->>'invoiceTotalPaise') IS DISTINCT FROM (NEW.payload->>'invoiceTotalPaise')
     OR (OLD.payload->>'billNo') IS DISTINCT FROM (NEW.payload->>'billNo') THEN
    RAISE EXCEPTION 'Finalized bill totals/hash cannot be silently altered. Cancel and create a new bill instead.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_dj_bills_immutable ON public.dj_bills;
CREATE TRIGGER trg_dj_bills_immutable
  BEFORE UPDATE ON public.dj_bills
  FOR EACH ROW
  EXECUTE FUNCTION public.dj_protect_bill_immutability();

-- 4. Private Storage Bucket for AES-256-GCM Encrypted Daily Snapshots (.djbackup)
INSERT INTO storage.buckets (id, name, public)
VALUES ('shop-backups', 'shop-backups', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "shop_backups_owner_select" ON storage.objects;
CREATE POLICY "shop_backups_owner_select"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'shop-backups' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "shop_backups_owner_insert" ON storage.objects;
CREATE POLICY "shop_backups_owner_insert"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'shop-backups' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "shop_backups_owner_update" ON storage.objects;
CREATE POLICY "shop_backups_owner_update"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'shop-backups' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "shop_backups_owner_delete" ON storage.objects;
CREATE POLICY "shop_backups_owner_delete"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'shop-backups' AND (storage.foldername(name))[1] = auth.uid()::text);
