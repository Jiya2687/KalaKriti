-- KalaKriti 2.0 PostgreSQL / Supabase Migration
-- Covers unique Product IDs, Order IDs, server-authoritative paise payments,
-- webhooks, refunds, audit logs, wishlists, verified reviews, and activity tracking.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Products (add permanent immutable product_code: KK-ART-XXXXXX)
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  product_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  materials TEXT,
  color TEXT,
  craft_technique TEXT,
  description_english TEXT,
  description_hindi TEXT,
  tags TEXT[] DEFAULT '{}',
  price_paise INTEGER NOT NULL CHECK (price_paise > 0),
  old_price_paise INTEGER,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft')),
  emoji TEXT DEFAULT '🏺',
  views INTEGER NOT NULL DEFAULT 0,
  sold INTEGER NOT NULL DEFAULT 0,
  image_original TEXT,
  image_enhanced TEXT,
  artisan_id TEXT NOT NULL,
  artisan_name TEXT NOT NULL,
  artisan_location TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_code ON public.products (product_code);
CREATE INDEX IF NOT EXISTS idx_products_artisan ON public.products (artisan_id);

-- 2. Orders (unique immutable order_code: KK-2026-XXXXXX + idempotency_key)
CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  order_code TEXT UNIQUE NOT NULL,
  tracking_id TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  customer_id TEXT NOT NULL,
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  shipping_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (shipping_fee_paise >= 0),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  shipping_details JSONB NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'Initiated',
  order_status TEXT NOT NULL DEFAULT 'Order Placed',
  courier_partner TEXT NOT NULL DEFAULT 'Manual Artisan Dispatch (No Live Courier API)',
  estimated_delivery TEXT,
  tracking_timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_fulfillment_meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_code ON public.orders (order_code);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON public.orders (customer_id);

-- 3. Order Items (permanent Order <-> Product <-> Artisan line-item attribution)
CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_code TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_code TEXT,
  product_name TEXT NOT NULL,
  category TEXT,
  artisan_id TEXT NOT NULL,
  artisan_name TEXT NOT NULL,
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total_paise INTEGER NOT NULL CHECK (line_total_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_artisan ON public.order_items (artisan_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON public.order_items (product_id);

-- 4. Payments
CREATE TABLE IF NOT EXISTS public.payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_code TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  gateway TEXT NOT NULL CHECK (gateway IN ('razorpay', 'upi_manual', 'cod')),
  gateway_order_id TEXT UNIQUE,
  gateway_payment_id TEXT UNIQUE,
  gateway_signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  utr_number TEXT,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL CHECK (
    status IN (
      'Initiated',
      'Pending',
      'Pending Verification',
      'Under Review',
      'Successful',
      'Failed',
      'Cancelled',
      'Refund Pending',
      'Refunded'
    )
  ),
  verification_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments (order_id);
CREATE INDEX IF NOT EXISTS idx_payments_utr ON public.payments (utr_number);

-- 5. Payment Attempts
CREATE TABLE IF NOT EXISTS public.payment_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id TEXT NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  gateway TEXT NOT NULL,
  status TEXT NOT NULL,
  error_code TEXT,
  error_description TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Payment Webhooks (deduplicated via unique event_id)
CREATE TABLE IF NOT EXISTS public.payment_webhooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  gateway TEXT NOT NULL DEFAULT 'razorpay',
  payload JSONB NOT NULL,
  signature_valid BOOLEAN NOT NULL DEFAULT FALSE,
  processed BOOLEAN NOT NULL DEFAULT FALSE,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Refunds
CREATE TABLE IF NOT EXISTS public.refunds (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  payment_id TEXT NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  gateway_refund_id TEXT UNIQUE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Initiated', 'Refund Pending', 'Refunded', 'Failed', 'Not Applicable')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Payment Audit Logs
CREATE TABLE IF NOT EXISTS public.payment_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT,
  payment_id TEXT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Wishlists (duplicate-proof per user + product)
CREATE TABLE IF NOT EXISTS public.wishlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_wishlists_user ON public.wishlists (user_id);

-- 10. Verified Product Reviews
CREATE TABLE IF NOT EXISTS public.product_reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  photo_url TEXT,
  verified_purchase BOOLEAN NOT NULL DEFAULT TRUE,
  artisan_reply TEXT,
  artisan_reply_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id, product_id, customer_id)
);

CREATE INDEX IF NOT EXISTS idx_reviews_product ON public.product_reviews (product_id);

-- 11. User Activity (for Personalized Recommendations & Real View/Conversion Metrics)
CREATE TABLE IF NOT EXISTS public.user_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('view', 'wishlist_add', 'cart_add', 'purchase', 'search')),
  product_id TEXT,
  category TEXT,
  price_paise INTEGER,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_user ON public.user_activity (user_id, created_at DESC);

-- Enable Row Level Security
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_activity ENABLE ROW LEVEL SECURITY;

-- Basic RLS Policies (service_role bypasses RLS automatically on server; client uses auth.uid()::text)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read published products') THEN
    CREATE POLICY "Public read published products" ON public.products
      FOR SELECT USING (status = 'published' OR auth.uid()::text = artisan_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Artisan manage own products') THEN
    CREATE POLICY "Artisan manage own products" ON public.products
      FOR ALL USING (auth.uid()::text = artisan_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Customer read own orders') THEN
    CREATE POLICY "Customer read own orders" ON public.orders
      FOR SELECT USING (auth.uid()::text = customer_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'User manage own wishlist') THEN
    CREATE POLICY "User manage own wishlist" ON public.wishlists
      FOR ALL USING (auth.uid()::text = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read reviews') THEN
    CREATE POLICY "Public read reviews" ON public.product_reviews
      FOR SELECT USING (TRUE);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Customer manage own reviews') THEN
    CREATE POLICY "Customer manage own reviews" ON public.product_reviews
      FOR ALL USING (auth.uid()::text = customer_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'User manage own activity') THEN
    CREATE POLICY "User manage own activity" ON public.user_activity
      FOR ALL USING (auth.uid()::text = user_id);
  END IF;
END $$;
