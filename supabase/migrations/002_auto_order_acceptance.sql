-- KalaKriti 2.0: AI-Powered Automatic Order Acceptance & Atomic Inventory Reservation
-- Extends products, orders, artisan automation settings, inventory reservations, and movement history.

-- 1. Product inventory & made-to-order columns
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS reserved_quantity INTEGER NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  ADD COLUMN IF NOT EXISTS made_to_order BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS estimated_prep_hours INTEGER NOT NULL DEFAULT 24 CHECK (estimated_prep_hours > 0),
  ADD COLUMN IF NOT EXISTS allow_auto_accept BOOLEAN NOT NULL DEFAULT TRUE;

-- Ensure reserved_quantity never exceeds physical quantity
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_reserved_lte_qty'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT chk_products_reserved_lte_qty CHECK (reserved_quantity <= quantity);
  END IF;
END $$;

-- 2. Artisan automation & production capacity settings
CREATE TABLE IF NOT EXISTS public.artisan_settings (
  artisan_id TEXT PRIMARY KEY,
  auto_accept_orders BOOLEAN NOT NULL DEFAULT TRUE,
  orders_paused BOOLEAN NOT NULL DEFAULT FALSE,
  artisan_available BOOLEAN NOT NULL DEFAULT TRUE,
  production_capacity INTEGER NOT NULL DEFAULT 5 CHECK (production_capacity >= 0),
  default_prep_hours INTEGER NOT NULL DEFAULT 36 CHECK (default_prep_hours > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Order automation & availability columns
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS availability_status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS auto_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS auto_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reservation_id TEXT,
  ADD COLUMN IF NOT EXISTS reservation_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS availability_checks JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS expected_prep_hours INTEGER,
  ADD COLUMN IF NOT EXISTS expected_prep_text TEXT,
  ADD COLUMN IF NOT EXISTS ai_availability_note TEXT;

-- 4. Inventory Reservations (1 active reservation max per order_id to prevent duplicate reservation)
CREATE TABLE IF NOT EXISTS public.inventory_reservations (
  id TEXT PRIMARY KEY,
  order_id TEXT UNIQUE NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_code TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('RESERVED', 'RELEASED', 'FULFILLED', 'EXPIRED')),
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reservations_status ON public.inventory_reservations (status, expires_at);

-- 5. Inventory Movement History Ledger
CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL,
  product_code TEXT,
  order_id TEXT,
  order_code TEXT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('RESERVE', 'RELEASE', 'FULFILL', 'RESTOCK', 'ADJUSTMENT')),
  quantity_delta INTEGER NOT NULL,
  stock_before INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  reserved_before INTEGER NOT NULL,
  reserved_after INTEGER NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inv_movements_product ON public.inventory_movements (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inv_movements_order ON public.inventory_movements (order_id);

-- 6. Atomic Reservation RPC with Row-Level Locking (FOR UPDATE)
CREATE OR REPLACE FUNCTION public.reserve_order_inventory(
  p_reservation_id TEXT,
  p_order_id TEXT,
  p_order_code TEXT,
  p_items JSONB,
  p_expires_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing RECORD;
  v_item JSONB;
  v_prod RECORD;
  v_qty INTEGER;
  v_available INTEGER;
BEGIN
  -- Prevent duplicate reservation for the same order
  SELECT * INTO v_existing FROM public.inventory_reservations WHERE order_id = p_order_id FOR UPDATE;
  IF FOUND AND v_existing.status = 'RESERVED' THEN
    RETURN jsonb_build_object('ok', TRUE, 'deduplicated', TRUE, 'reservation_id', v_existing.id);
  END IF;

  -- Lock & verify all requested products first (sorted by product_id to prevent deadlocks)
  FOR v_item IN
    SELECT value FROM jsonb_array_elements(p_items) ORDER BY value->>'productId'
  LOOP
    v_qty := COALESCE((v_item->>'qty')::INTEGER, 0);
    IF v_qty <= 0 THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'Invalid quantity');
    END IF;

    SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'productId') FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'Product not found', 'productId', v_item->>'productId');
    END IF;

    IF v_prod.status <> 'published' THEN
      RETURN jsonb_build_object('ok', FALSE, 'error', 'Product is not published', 'productId', v_prod.id);
    END IF;

    IF COALESCE(v_prod.made_to_order, FALSE) = FALSE THEN
      v_available := GREATEST(0, v_prod.quantity - v_prod.reserved_quantity);
      IF v_available < v_qty THEN
        RETURN jsonb_build_object(
          'ok', FALSE,
          'error', 'Insufficient available inventory',
          'productId', v_prod.id,
          'available', v_available,
          'requested', v_qty
        );
      END IF;
    END IF;
  END LOOP;

  -- Commit reservations atomically
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'qty')::INTEGER;
    SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'productId');
    IF COALESCE(v_prod.made_to_order, FALSE) = FALSE THEN
      UPDATE public.products
      SET reserved_quantity = reserved_quantity + v_qty,
          updated_at = NOW()
      WHERE id = v_prod.id;

      INSERT INTO public.inventory_movements (
        product_id, product_code, order_id, order_code, movement_type,
        quantity_delta, stock_before, stock_after, reserved_before, reserved_after, reason
      ) VALUES (
        v_prod.id, v_prod.product_code, p_order_id, p_order_code, 'RESERVE',
        -v_qty, v_prod.quantity, v_prod.quantity, v_prod.reserved_quantity, v_prod.reserved_quantity + v_qty,
        'Atomic order reservation'
      );
    END IF;
  END LOOP;

  INSERT INTO public.inventory_reservations (id, order_id, order_code, status, items, expires_at)
  VALUES (p_reservation_id, p_order_id, p_order_code, 'RESERVED', p_items, p_expires_at)
  ON CONFLICT (order_id) DO UPDATE
    SET status = 'RESERVED', items = p_items, expires_at = p_expires_at, updated_at = NOW();

  RETURN jsonb_build_object('ok', TRUE, 'deduplicated', FALSE, 'reservation_id', p_reservation_id);
END;
$$;

-- 7. Atomic Release RPC (Cancellation / Payment Failure / Timeout Expiry)
CREATE OR REPLACE FUNCTION public.release_order_inventory(
  p_order_id TEXT,
  p_reason TEXT DEFAULT 'Reservation released'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_res RECORD;
  v_item JSONB;
  v_prod RECORD;
  v_qty INTEGER;
BEGIN
  SELECT * INTO v_res FROM public.inventory_reservations WHERE order_id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_res.status <> 'RESERVED' THEN
    RETURN jsonb_build_object('ok', TRUE, 'released', FALSE);
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_res.items)
  LOOP
    v_qty := COALESCE((v_item->>'qty')::INTEGER, 0);
    SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'productId') FOR UPDATE;
    IF FOUND AND COALESCE(v_prod.made_to_order, FALSE) = FALSE AND v_qty > 0 THEN
      UPDATE public.products
      SET reserved_quantity = GREATEST(0, reserved_quantity - v_qty),
          updated_at = NOW()
      WHERE id = v_prod.id;

      INSERT INTO public.inventory_movements (
        product_id, product_code, order_id, order_code, movement_type,
        quantity_delta, stock_before, stock_after, reserved_before, reserved_after, reason
      ) VALUES (
        v_prod.id, v_prod.product_code, p_order_id, v_res.order_code, 'RELEASE',
        v_qty, v_prod.quantity, v_prod.quantity, v_prod.reserved_quantity, GREATEST(0, v_prod.reserved_quantity - v_qty),
        p_reason
      );
    END IF;
  END LOOP;

  UPDATE public.inventory_reservations
  SET status = 'RELEASED', updated_at = NOW()
  WHERE order_id = p_order_id;

  RETURN jsonb_build_object('ok', TRUE, 'released', TRUE);
END;
$$;

ALTER TABLE public.artisan_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Artisan manage own settings') THEN
    CREATE POLICY "Artisan manage own settings" ON public.artisan_settings
      FOR ALL USING (auth.uid()::text = artisan_id);
  END IF;
END $$;
