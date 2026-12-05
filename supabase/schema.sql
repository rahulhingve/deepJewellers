-- =============================================================================
-- M/s. Deep Jewellers — Supabase v2.0 Industry-Grade Schema
-- Includes:
--   1. Dedicated `dj_shops` ('deep-jewellers') independent of auth.users
--   2. Role-based `dj_user_profiles` ('super_admin' | 'shop_owner')
--   3. Safe migration of existing v1 tables (shop_id UUID -> TEXT 'deep-jewellers')
--   4. Append-only `dj_bill_archive` (automatic trigger on INSERT/UPDATE/DELETE)
--   5. Append-only `dj_admin_logs` (Super Admin activity trail)
--   6. Live Realtime sync + strict Row Level Security + Super Admin RPCs
--
-- Paste & click RUN once inside Supabase Dashboard -> SQL Editor
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. Shops Table (Independent of individual auth users — deleting a user NEVER deletes bills!)
CREATE TABLE IF NOT EXISTS public.dj_shops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.dj_shops (id, name)
VALUES ('deep-jewellers', 'M/s. Deep Jewellers')
ON CONFLICT (id) DO NOTHING;

-- 2. User Profiles & Roles (Mandatory Login Gate + Super Admin Portal)
CREATE TABLE IF NOT EXISTS public.dj_user_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'shop_owner')),
  shop_id TEXT NOT NULL REFERENCES public.dj_shops(id) ON DELETE RESTRICT DEFAULT 'deep-jewellers',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Automatically seed rahulpawarwork@gmail.com as Super Admin if already registered in auth.users
INSERT INTO public.dj_user_profiles (user_id, username, email, display_name, role, shop_id, is_active)
SELECT id, 'superadmin', email, 'Rahul (Super Admin)', 'super_admin', 'deep-jewellers', TRUE
FROM auth.users
WHERE LOWER(email) = 'rahulpawarwork@gmail.com'
ON CONFLICT (user_id) DO UPDATE
SET role = 'super_admin', is_active = TRUE, updated_at = NOW();

-- Also seed deepjewellers@deepjewellers.app as shop_owner if already registered in auth.users
INSERT INTO public.dj_user_profiles (user_id, username, email, display_name, role, shop_id, is_active)
SELECT id, 'deepjewellers', email, 'M/s. Deep Jewellers', 'shop_owner', 'deep-jewellers', TRUE
FROM auth.users
WHERE LOWER(email) = 'deepjewellers@deepjewellers.app'
ON CONFLICT (user_id) DO NOTHING;

-- Auto-link future Dashboard-created @deepjewellers.app shop accounts & Super Admin into dj_user_profiles
CREATE OR REPLACE FUNCTION public.dj_sync_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := LOWER(COALESCE(NEW.email, ''));
  v_base TEXT;
BEGIN
  IF v_email = 'rahulpawarwork@gmail.com' THEN
    INSERT INTO public.dj_user_profiles (user_id, username, email, display_name, role, shop_id, is_active)
    VALUES (NEW.id, 'superadmin', v_email, 'Rahul (Super Admin)', 'super_admin', 'deep-jewellers', TRUE)
    ON CONFLICT (user_id) DO UPDATE SET role = 'super_admin', is_active = TRUE, updated_at = NOW();
  ELSIF v_email LIKE '%@deepjewellers.app' THEN
    v_base := SPLIT_PART(v_email, '@', 1);
    INSERT INTO public.dj_user_profiles (user_id, username, email, display_name, role, shop_id, is_active)
    VALUES (NEW.id, v_base, v_email, 'M/s. Deep Jewellers', 'shop_owner', 'deep-jewellers', TRUE)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dj_auth_user_profile ON auth.users;
CREATE TRIGGER trg_dj_auth_user_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.dj_sync_new_auth_user();

-- 3. Active Synced Tables (Create if new OR migrate existing v1 UUID shop_id -> TEXT 'deep-jewellers')
DO $$
DECLARE
  tbl TEXT;
  col_type TEXT;
  fk_name TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'dj_shop_profile',
    'dj_daily_rates',
    'dj_presets',
    'dj_customers',
    'dj_bills',
    'dj_payments'
  ] LOOP
    -- Create table cleanly if it doesn't exist yet
    EXECUTE format('
      CREATE TABLE IF NOT EXISTS public.%I (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL DEFAULT ''deep-jewellers'' REFERENCES public.dj_shops(id) ON DELETE RESTRICT,
        payload JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        deleted_at TIMESTAMPTZ
      )', tbl);

    -- Check if existing v1 table has UUID shop_id; migrate cleanly to TEXT ''deep-jewellers''
    SELECT data_type INTO col_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'shop_id';

    IF col_type = 'uuid' THEN
      -- Drop old RLS policy first (depends on shop_id column type)
      EXECUTE format('DROP POLICY IF EXISTS "shop_owner_all" ON public.%I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS "dj_authenticated_access" ON public.%I', tbl);

      -- Drop old FK referencing auth.users(id)
      FOR fk_name IN
        SELECT conname FROM pg_constraint
        WHERE conrelid = format('public.%I', tbl)::regclass AND contype = 'f'
      LOOP
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', tbl, fk_name);
      END LOOP;

      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN shop_id DROP DEFAULT', tbl);
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN shop_id TYPE TEXT USING ''deep-jewellers''', tbl);
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN shop_id SET DEFAULT ''deep-jewellers''', tbl);
      EXECUTE format('UPDATE public.%I SET shop_id = ''deep-jewellers'' WHERE shop_id <> ''deep-jewellers''', tbl);
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (shop_id) REFERENCES public.dj_shops(id) ON DELETE RESTRICT',
        tbl, tbl || '_shop_fk'
      );
    END IF;
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS idx_dj_customers_sync ON public.dj_customers(shop_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_dj_bills_sync ON public.dj_bills(shop_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_dj_payments_sync ON public.dj_payments(shop_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_dj_presets_sync ON public.dj_presets(shop_id, updated_at);

-- 4. Permanent Append-Only Bill Archive ("Kachcha Chittha" — NEVER loses history!)
CREATE TABLE IF NOT EXISTS public.dj_bill_archive (
  archive_id BIGSERIAL PRIMARY KEY,
  shop_id TEXT NOT NULL DEFAULT 'deep-jewellers',
  bill_id TEXT NOT NULL,
  bill_no TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL, -- INSERT | UPDATE | SOFT_DELETE | HARD_DELETE | RESTORE
  actor_user_id UUID,
  actor_email TEXT NOT NULL DEFAULT 'system',
  reason TEXT NOT NULL DEFAULT '',
  old_payload JSONB,
  new_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dj_bill_archive_shop ON public.dj_bill_archive(shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dj_bill_archive_bill ON public.dj_bill_archive(bill_id, created_at DESC);

-- 5. Permanent Append-Only Super Admin Audit Logs
CREATE TABLE IF NOT EXISTS public.dj_admin_logs (
  id BIGSERIAL PRIMARY KEY,
  shop_id TEXT NOT NULL DEFAULT 'deep-jewellers',
  admin_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL, -- BILL_EDIT | BILL_ARCHIVE | BILL_RESTORE | PASSWORD_RESET | USER_CREATE | USER_STATUS | CLEAR_TEST_DATA
  target_id TEXT NOT NULL DEFAULT '',
  target_label TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  before_json JSONB,
  after_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dj_admin_logs_shop ON public.dj_admin_logs(shop_id, created_at DESC);

-- 6. SECURITY DEFINER Role Helper Functions (Safe inside RLS without infinite recursion)
CREATE OR REPLACE FUNCTION public.dj_is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.dj_user_profiles
    WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.dj_has_shop_access(target_shop TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.dj_user_profiles
    WHERE user_id = auth.uid()
      AND is_active = TRUE
      AND (role = 'super_admin' OR shop_id = target_shop)
  );
$$;

-- Allows Login Screen to resolve a short static Shop ID (e.g. 'deepjewellers') to its auth email
CREATE OR REPLACE FUNCTION public.dj_resolve_login_email(p_identifier TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cleaned TEXT := LOWER(TRIM(COALESCE(p_identifier, '')));
  resolved TEXT;
BEGIN
  IF cleaned = '' THEN RETURN NULL; END IF;
  IF POSITION('@' IN cleaned) > 0 THEN
    RETURN cleaned;
  END IF;
  SELECT email INTO resolved
  FROM public.dj_user_profiles
  WHERE LOWER(username) = cleaned AND is_active = TRUE
  LIMIT 1;
  IF resolved IS NOT NULL THEN
    RETURN resolved;
  END IF;
  -- Fallback convention for static shop IDs
  RETURN cleaned || '@deepjewellers.app';
END;
$$;

-- Super Admin 1-Click Password Reset RPC (works directly via SQL without requiring CLI!)
CREATE OR REPLACE FUNCTION public.dj_admin_reset_password(
  p_target_user_id UUID,
  p_new_password TEXT,
  p_reason TEXT DEFAULT 'Reset by Super Admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_admin_email TEXT;
  v_target_email TEXT;
  v_target_username TEXT;
BEGIN
  IF NOT public.dj_is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: Super Admin role required.';
  END IF;
  IF LENGTH(COALESCE(p_new_password, '')) < 6 THEN
    RAISE EXCEPTION 'Password must be at least 6 characters.';
  END IF;

  SELECT email INTO v_admin_email FROM public.dj_user_profiles WHERE user_id = auth.uid();
  SELECT email, username INTO v_target_email, v_target_username
  FROM public.dj_user_profiles WHERE user_id = p_target_user_id;

  IF v_target_email IS NULL THEN
    RAISE EXCEPTION 'Target user not found.';
  END IF;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf')),
      email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
      updated_at = NOW()
  WHERE id = p_target_user_id;

  INSERT INTO public.dj_admin_logs (
    shop_id, admin_user_id, admin_email, action, target_id, target_label, reason
  ) VALUES (
    'deep-jewellers', auth.uid(), COALESCE(v_admin_email, 'super_admin'),
    'PASSWORD_RESET', p_target_user_id::TEXT, COALESCE(v_target_username, v_target_email),
    COALESCE(NULLIF(TRIM(p_reason), ''), 'Password reset by Super Admin')
  );

  RETURN jsonb_build_object('ok', TRUE, 'username', v_target_username, 'email', v_target_email);
END;
$$;

-- 7. Automatic Bill Archive & Immutability Triggers
CREATE OR REPLACE FUNCTION public.dj_protect_bill_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Super Admin (or SQL Dashboard maintenance where auth.uid() is NULL) is allowed to repair/archive bills
  IF auth.uid() IS NULL OR public.dj_is_super_admin() THEN
    RETURN NEW;
  END IF;

  -- Shop Owner cannot alter finalized bill totals, billNo, or billHash (only cancel or update udhaar payment)
  IF (OLD.payload->>'billHash') IS DISTINCT FROM (NEW.payload->>'billHash')
     OR (OLD.payload->>'invoiceTotalPaise') IS DISTINCT FROM (NEW.payload->>'invoiceTotalPaise')
     OR (OLD.payload->>'billNo') IS DISTINCT FROM (NEW.payload->>'billNo') THEN
    RAISE EXCEPTION 'Finalized bill totals cannot be modified by shop user. Contact Super Admin or cancel bill.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dj_bills_immutable ON public.dj_bills;
CREATE TRIGGER trg_dj_bills_immutable
  BEFORE UPDATE ON public.dj_bills
  FOR EACH ROW
  EXECUTE FUNCTION public.dj_protect_bill_immutability();

-- Append-Only Archive Trigger: copies EVERY Insert / Update / Soft-Delete / Hard-Delete into dj_bill_archive
CREATE OR REPLACE FUNCTION public.dj_archive_bill_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT;
  v_event TEXT;
BEGIN
  SELECT email INTO v_email FROM public.dj_user_profiles WHERE user_id = auth.uid();

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.dj_bill_archive (shop_id, bill_id, bill_no, event_type, actor_user_id, actor_email, new_payload)
    VALUES (NEW.shop_id, NEW.id, COALESCE(NEW.payload->>'billNo', ''), 'INSERT', auth.uid(), COALESCE(v_email, 'system'), NEW.payload);
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
      v_event := 'SOFT_DELETE';
    ELSIF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
      v_event := 'RESTORE';
    ELSE
      v_event := 'UPDATE';
    END IF;
    INSERT INTO public.dj_bill_archive (shop_id, bill_id, bill_no, event_type, actor_user_id, actor_email, old_payload, new_payload)
    VALUES (NEW.shop_id, NEW.id, COALESCE(NEW.payload->>'billNo', OLD.payload->>'billNo', ''), v_event, auth.uid(), COALESCE(v_email, 'system'), OLD.payload, NEW.payload);
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.dj_bill_archive (shop_id, bill_id, bill_no, event_type, actor_user_id, actor_email, old_payload)
    VALUES (OLD.shop_id, OLD.id, COALESCE(OLD.payload->>'billNo', ''), 'HARD_DELETE', auth.uid(), COALESCE(v_email, 'dashboard-sql'), OLD.payload);
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_dj_bills_archive ON public.dj_bills;
CREATE TRIGGER trg_dj_bills_archive
  AFTER INSERT OR UPDATE OR DELETE ON public.dj_bills
  FOR EACH ROW
  EXECUTE FUNCTION public.dj_archive_bill_change();

-- 8. Explicit Privileges & Strict Row Level Security
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dj_resolve_login_email(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dj_is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dj_has_shop_access(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dj_admin_reset_password(UUID, TEXT, TEXT) TO authenticated;

GRANT SELECT ON public.dj_shops TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.dj_user_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.dj_shop_profile,
  public.dj_daily_rates,
  public.dj_presets,
  public.dj_customers,
  public.dj_bills,
  public.dj_payments
TO authenticated;

-- Archive & Admin Logs are STRICTLY APPEND-ONLY (nobody can delete or edit history!)
GRANT SELECT ON public.dj_bill_archive TO authenticated;
GRANT SELECT, INSERT ON public.dj_admin_logs TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.dj_bill_archive_archive_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.dj_admin_logs_id_seq TO authenticated;
REVOKE UPDATE, DELETE ON public.dj_bill_archive FROM authenticated, anon;
REVOKE UPDATE, DELETE ON public.dj_admin_logs FROM authenticated, anon;

-- Block all anonymous table reads/writes
REVOKE ALL ON TABLE
  public.dj_shops,
  public.dj_user_profiles,
  public.dj_shop_profile,
  public.dj_daily_rates,
  public.dj_presets,
  public.dj_customers,
  public.dj_bills,
  public.dj_payments,
  public.dj_bill_archive,
  public.dj_admin_logs
FROM anon;

-- Enable RLS everywhere
ALTER TABLE public.dj_shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_shop_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_daily_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_bill_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dj_admin_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dj_shops_read" ON public.dj_shops;
CREATE POLICY "dj_shops_read" ON public.dj_shops
  FOR SELECT TO authenticated
  USING (public.dj_has_shop_access(id));

DROP POLICY IF EXISTS "dj_profiles_read" ON public.dj_user_profiles;
CREATE POLICY "dj_profiles_read" ON public.dj_user_profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.dj_is_super_admin());

DROP POLICY IF EXISTS "dj_profiles_admin_write" ON public.dj_user_profiles;
CREATE POLICY "dj_profiles_admin_write" ON public.dj_user_profiles
  FOR ALL TO authenticated
  USING (public.dj_is_super_admin())
  WITH CHECK (public.dj_is_super_admin());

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
    EXECUTE format('DROP POLICY IF EXISTS "dj_authenticated_access" ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY "dj_authenticated_access" ON public.%I FOR ALL TO authenticated USING (public.dj_has_shop_access(shop_id)) WITH CHECK (public.dj_has_shop_access(shop_id))',
      tbl
    );
  END LOOP;
END $$;

DROP POLICY IF EXISTS "dj_archive_admin_read" ON public.dj_bill_archive;
CREATE POLICY "dj_archive_admin_read" ON public.dj_bill_archive
  FOR SELECT TO authenticated
  USING (public.dj_is_super_admin());

DROP POLICY IF EXISTS "dj_admin_logs_read" ON public.dj_admin_logs;
CREATE POLICY "dj_admin_logs_read" ON public.dj_admin_logs
  FOR SELECT TO authenticated
  USING (public.dj_is_super_admin());

DROP POLICY IF EXISTS "dj_admin_logs_insert" ON public.dj_admin_logs;
CREATE POLICY "dj_admin_logs_insert" ON public.dj_admin_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.dj_is_super_admin());

-- 9. Enable Live Realtime Sync (including DELETE events via REPLICA IDENTITY FULL)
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
    EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', tbl);
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END $$;
