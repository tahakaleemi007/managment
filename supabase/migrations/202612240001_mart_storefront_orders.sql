-- Migration 4: Customer storefront (MART) orders, order_items, public storefront view, strict RLS, atomic checkout RPC, and Admin-only management login

-- 1. Customer orders table
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  shipping_address text NOT NULL,
  pincode text NOT NULL,
  payment_method text NOT NULL CHECK (payment_method IN ('cod', 'demo_online')),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'demo_paid')),
  order_status text NOT NULL DEFAULT 'placed' CHECK (order_status IN ('placed', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  subtotal_taxable numeric(12, 2) NOT NULL CHECK (subtotal_taxable >= 0),
  gst_total numeric(12, 2) NOT NULL CHECK (gst_total >= 0),
  grand_total numeric(12, 2) NOT NULL CHECK (grand_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orders_customer_name_chk CHECK (char_length(btrim(customer_name)) BETWEEN 2 AND 100),
  CONSTRAINT orders_customer_phone_chk CHECK (char_length(btrim(customer_phone)) BETWEEN 7 AND 20),
  CONSTRAINT orders_address_chk CHECK (char_length(btrim(shipping_address)) BETWEEN 5 AND 400),
  CONSTRAINT orders_pincode_chk CHECK (pincode ~ '^\d{6}$')
);

CREATE INDEX IF NOT EXISTS orders_customer_created_idx
  ON public.orders (customer_id, created_at DESC);

-- 2. Snapshot order line items (protects historical orders from future product edits)
CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  barcode text NOT NULL,
  product_name text NOT NULL,
  variant text,
  image_url text,
  unit_price_snapshot numeric(12, 2) NOT NULL CHECK (unit_price_snapshot > 0),
  gst_percent_snapshot numeric(5, 2) NOT NULL CHECK (gst_percent_snapshot >= 0 AND gst_percent_snapshot <= 100),
  price_includes_gst_snapshot boolean NOT NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  taxable_amount numeric(12, 2) NOT NULL CHECK (taxable_amount >= 0),
  gst_amount numeric(12, 2) NOT NULL CHECK (gst_amount >= 0),
  line_total numeric(12, 2) NOT NULL CHECK (line_total >= 0)
);

CREATE INDEX IF NOT EXISTS order_items_order_id_idx ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS order_items_product_id_idx ON public.order_items (product_id);

-- 3. Customer-safe product catalog projection (explicitly excludes cost_price & low_stock_threshold)
CREATE OR REPLACE VIEW public.storefront_products
WITH (security_invoker = true) AS
SELECT
  id,
  barcode,
  name,
  price,
  gst_percent,
  price_includes_gst,
  category,
  brand,
  variant,
  sku,
  hsn_code,
  stock_quantity,
  unit,
  description,
  image_url,
  parent_product_id,
  created_at,
  updated_at
FROM public.products;

-- 4. Lock down authenticated customer access to internal tables and sensitive product columns
-- Legacy POS app uses anon + PIN; MART customers authenticate into role "authenticated" via Supabase Auth.
REVOKE ALL ON public.products FROM authenticated;
GRANT SELECT (
  id,
  barcode,
  name,
  price,
  gst_percent,
  price_includes_gst,
  category,
  brand,
  variant,
  sku,
  hsn_code,
  stock_quantity,
  unit,
  description,
  image_url,
  parent_product_id,
  created_at,
  updated_at
) ON public.products TO authenticated;
GRANT SELECT ON public.storefront_products TO anon, authenticated;

DROP POLICY IF EXISTS "Shop products insert" ON public.products;
CREATE POLICY "Shop products insert"
  ON public.products
  FOR INSERT
  TO anon
  WITH CHECK (
    char_length(btrim(barcode)) BETWEEN 1 AND 128
    AND char_length(btrim(name)) BETWEEN 2 AND 100
    AND price > 0
    AND gst_percent >= 0
    AND gst_percent <= 100
  );

DROP POLICY IF EXISTS "Shop products update" ON public.products;
CREATE POLICY "Shop products update"
  ON public.products
  FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (
    char_length(btrim(barcode)) BETWEEN 1 AND 128
    AND char_length(btrim(name)) BETWEEN 2 AND 100
    AND price > 0
    AND gst_percent >= 0
    AND gst_percent <= 100
  );

DROP POLICY IF EXISTS "Shop products delete" ON public.products;
CREATE POLICY "Shop products delete"
  ON public.products
  FOR DELETE
  TO anon
  USING (true);

-- Prevent authenticated customers from reading/mutating internal billing, ledger, audit, or staff user tables
REVOKE ALL ON public.stock_ledger, public.bills, public.bill_items, public.credit_notes, public.credit_note_items, public.audit_logs, public.shop_users FROM authenticated;

DROP POLICY IF EXISTS "Shop ledger read" ON public.stock_ledger;
CREATE POLICY "Shop ledger read" ON public.stock_ledger FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS "Shop ledger insert" ON public.stock_ledger;
CREATE POLICY "Shop ledger insert" ON public.stock_ledger FOR INSERT TO anon WITH CHECK (quantity_delta <> 0 AND balance_after >= 0);

DROP POLICY IF EXISTS "Shop bills read" ON public.bills;
CREATE POLICY "Shop bills read" ON public.bills FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS "Shop bills insert" ON public.bills;
CREATE POLICY "Shop bills insert" ON public.bills FOR INSERT TO anon WITH CHECK (grand_total >= 0);
DROP POLICY IF EXISTS "Shop bills update" ON public.bills;
CREATE POLICY "Shop bills update" ON public.bills FOR UPDATE TO anon USING (true) WITH CHECK (status IN ('finalized', 'cancelled'));

DROP POLICY IF EXISTS "Shop bill items read" ON public.bill_items;
CREATE POLICY "Shop bill items read" ON public.bill_items FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS "Shop bill items insert" ON public.bill_items;
CREATE POLICY "Shop bill items insert" ON public.bill_items FOR INSERT TO anon WITH CHECK (quantity > 0);
DROP POLICY IF EXISTS "Shop bill items update" ON public.bill_items;
CREATE POLICY "Shop bill items update" ON public.bill_items FOR UPDATE TO anon USING (true) WITH CHECK (returned_quantity <= quantity);

DROP POLICY IF EXISTS "Shop credit notes read" ON public.credit_notes;
CREATE POLICY "Shop credit notes read" ON public.credit_notes FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS "Shop credit notes insert" ON public.credit_notes;
CREATE POLICY "Shop credit notes insert" ON public.credit_notes FOR INSERT TO anon WITH CHECK (grand_total >= 0);
DROP POLICY IF EXISTS "Shop credit notes update" ON public.credit_notes;
CREATE POLICY "Shop credit notes update" ON public.credit_notes FOR UPDATE TO anon USING (true) WITH CHECK (grand_total >= 0);

DROP POLICY IF EXISTS "Shop credit note items read" ON public.credit_note_items;
CREATE POLICY "Shop credit note items read" ON public.credit_note_items FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS "Shop credit note items insert" ON public.credit_note_items;
CREATE POLICY "Shop credit note items insert" ON public.credit_note_items FOR INSERT TO anon WITH CHECK (quantity > 0);

DROP POLICY IF EXISTS "Shop audit logs read" ON public.audit_logs;
CREATE POLICY "Shop audit logs read" ON public.audit_logs FOR SELECT TO anon USING (true);
DROP POLICY IF EXISTS "Shop audit logs insert" ON public.audit_logs;
CREATE POLICY "Shop audit logs insert" ON public.audit_logs FOR INSERT TO anon WITH CHECK (char_length(btrim(summary)) > 0);

DROP POLICY IF EXISTS "Shop users public profile read" ON public.shop_users;
CREATE POLICY "Shop users public profile read" ON public.shop_users FOR SELECT TO anon USING (true);

-- Storage bucket: authenticated MART customers can read product images, never upload/overwrite/delete
DROP POLICY IF EXISTS "Product images upload" ON storage.objects;
CREATE POLICY "Product images upload"
  ON storage.objects FOR INSERT TO anon
  WITH CHECK (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Product images update" ON storage.objects;
CREATE POLICY "Product images update"
  ON storage.objects FOR UPDATE TO anon
  USING (bucket_id = 'product-images')
  WITH CHECK (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Product images delete" ON storage.objects;
CREATE POLICY "Product images delete"
  ON storage.objects FOR DELETE TO anon
  USING (bucket_id = 'product-images');

-- 5. Strict RLS on orders & order_items (customers can read ONLY their own orders; no direct writes)
REVOKE ALL ON public.orders, public.order_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.orders, public.order_items TO authenticated;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers read own orders" ON public.orders;
CREATE POLICY "Customers read own orders"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (customer_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Customers read own order items" ON public.order_items;
CREATE POLICY "Customers read own order items"
  ON public.order_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_items.order_id
        AND o.customer_id = (SELECT auth.uid())
    )
  );

-- 6. Enforce Admin-only login on management portal RPC
CREATE OR REPLACE FUNCTION public.verify_shop_login(
  p_username text,
  p_passcode text
)
RETURNS TABLE (id uuid, username text, display_name text, role text, active boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_user text;
BEGIN
  v_clean_user := lower(COALESCE(public.sanitize_text_field(p_username, 40), ''));
  RETURN QUERY
  SELECT u.id, u.username, u.display_name, u.role, u.active
  FROM public.shop_users u
  WHERE u.username = v_clean_user
    AND u.role = 'admin'
    AND u.active = true
    AND u.passcode_hash = extensions.crypt(COALESCE(p_passcode, ''), u.passcode_hash);
END;
$$;

-- 7. Atomic storefront checkout RPC: verifies customer auth, calculates totals server-side, prevents negative stock, snapshots items, updates stock_ledger
CREATE OR REPLACE FUNCTION public.place_store_order(
  p_items jsonb,
  p_customer_name text,
  p_customer_phone text,
  p_shipping_address text,
  p_pincode text,
  p_payment_method text DEFAULT 'cod'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_clean_name text;
  v_clean_phone text;
  v_clean_address text;
  v_clean_pincode text;
  v_pay_method text;
  v_pay_status text;
  v_order_id uuid;
  v_order_no text;
  v_line record;
  v_prod public.products;
  v_before numeric(12, 3);
  v_after numeric(12, 3);
  v_raw_base numeric;
  v_raw_total numeric;
  v_line_taxable numeric(12, 2);
  v_line_gst numeric(12, 2);
  v_line_total numeric(12, 2);
  v_sum_raw_base numeric := 0;
  v_sum_raw_total numeric := 0;
  v_order_taxable numeric(12, 2);
  v_order_gst numeric(12, 2);
  v_order_total numeric(12, 2);
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in to place an order.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Your cart is empty.' USING ERRCODE = 'check_violation';
  END IF;

  v_clean_name := public.sanitize_text_field(p_customer_name, 100);
  v_clean_phone := regexp_replace(COALESCE(public.sanitize_text_field(p_customer_phone, 24), ''), '[^0-9+]', '', 'g');
  v_clean_address := public.sanitize_text_field(p_shipping_address, 400);
  v_clean_pincode := btrim(COALESCE(p_pincode, ''));
  v_pay_method := lower(btrim(COALESCE(p_payment_method, 'cod')));

  IF v_clean_name IS NULL OR char_length(v_clean_name) < 2 THEN
    RAISE EXCEPTION 'Full name (at least 2 characters) is required.' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(v_clean_phone) < 7 OR char_length(v_clean_phone) > 20 THEN
    RAISE EXCEPTION 'Valid phone number is required.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_clean_address IS NULL OR char_length(v_clean_address) < 5 THEN
    RAISE EXCEPTION 'Complete delivery address is required.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_clean_pincode !~ '^\d{6}$' THEN
    RAISE EXCEPTION 'Valid 6-digit Indian pincode is required.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_pay_method NOT IN ('cod', 'demo_online') THEN
    RAISE EXCEPTION 'Unsupported payment method.' USING ERRCODE = 'check_violation';
  END IF;

  v_pay_status := CASE WHEN v_pay_method = 'demo_online' THEN 'demo_paid' ELSE 'pending' END;
  v_order_no := 'ORD-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.orders (
    order_number, customer_id, customer_name, customer_phone, shipping_address, pincode,
    payment_method, payment_status, order_status,
    subtotal_taxable, gst_total, grand_total
  )
  VALUES (
    v_order_no, v_uid, v_clean_name, v_clean_phone, v_clean_address, v_clean_pincode,
    v_pay_method, v_pay_status, 'placed',
    0, 0, 0
  )
  RETURNING id INTO v_order_id;

  -- Aggregate quantities by product_id and lock in deterministic UUID order to avoid deadlocks or duplicate-line stock bypass
  FOR v_line IN
    SELECT
      (elem->>'product_id')::uuid AS pid,
      sum(round((elem->>'quantity')::numeric, 3)) AS qty
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem->>'product_id')::uuid
    ORDER BY (elem->>'product_id')::uuid
  LOOP
    IF v_line.qty IS NULL OR v_line.qty <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than 0.' USING ERRCODE = 'check_violation';
    END IF;

    SELECT * INTO v_prod
    FROM public.products
    WHERE id = v_line.pid
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'One or more products are no longer available.' USING ERRCODE = 'no_data_found';
    END IF;

    -- NULL stock_quantity is treated as Out of Stock (0) on the online store
    v_before := COALESCE(v_prod.stock_quantity, 0);
    IF v_before < v_line.qty THEN
      RAISE EXCEPTION 'OUT_OF_STOCK:%:available=%:requested=%', v_prod.name, v_before, v_line.qty
        USING ERRCODE = 'check_violation';
    END IF;

    v_after := v_before - v_line.qty;

    IF v_prod.price_includes_gst THEN
      v_raw_base := CASE WHEN v_prod.gst_percent = 0 THEN v_prod.price ELSE v_prod.price / (1 + v_prod.gst_percent / 100.0) END;
      v_raw_total := v_prod.price;
    ELSE
      v_raw_base := v_prod.price;
      v_raw_total := v_prod.price * (1 + v_prod.gst_percent / 100.0);
    END IF;

    v_sum_raw_base := v_sum_raw_base + (v_raw_base * v_line.qty);
    v_sum_raw_total := v_sum_raw_total + (v_raw_total * v_line.qty);

    v_line_total := round(v_raw_total * v_line.qty, 2);
    v_line_taxable := round(v_raw_base * v_line.qty, 2);
    v_line_gst := round(v_line_total - v_line_taxable, 2);

    UPDATE public.products
    SET stock_quantity = v_after
    WHERE id = v_prod.id;

    INSERT INTO public.order_items (
      order_id, product_id, barcode, product_name, variant, image_url,
      unit_price_snapshot, gst_percent_snapshot, price_includes_gst_snapshot,
      quantity, taxable_amount, gst_amount, line_total
    )
    VALUES (
      v_order_id, v_prod.id, v_prod.barcode, v_prod.name, v_prod.variant, v_prod.image_url,
      v_prod.price, v_prod.gst_percent, v_prod.price_includes_gst,
      v_line.qty, v_line_taxable, v_line_gst, v_line_total
    );

    INSERT INTO public.stock_ledger (
      product_id, movement_type, quantity_delta, balance_before, balance_after,
      reason, reference_type, reference_id, actor_name, actor_role
    )
    VALUES (
      v_prod.id, 'sale', -v_line.qty, v_before, v_after,
      'Online order via MART', 'online_order', v_order_no, 'MART Online', 'staff'
    );
  END LOOP;

  v_order_total := round(v_sum_raw_total, 2);
  v_order_taxable := round(v_sum_raw_base, 2);
  v_order_gst := round(v_order_total - v_order_taxable, 2);

  UPDATE public.orders
  SET
    subtotal_taxable = v_order_taxable,
    gst_total = v_order_gst,
    grand_total = v_order_total,
    updated_at = now()
  WHERE id = v_order_id;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_no,
    'subtotal_taxable', v_order_taxable,
    'gst_total', v_order_gst,
    'grand_total', v_order_total,
    'payment_method', v_pay_method,
    'payment_status', v_pay_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_store_order(jsonb, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_store_order(jsonb, text, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.verify_shop_login(text, text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_shop_login(text, text) TO anon;

REVOKE ALL ON FUNCTION public.bootstrap_shop_account(text, text, text, text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_shop_account(text, text, text, text) TO anon;

REVOKE ALL ON FUNCTION public.admin_create_shop_user(text, text, text, text, text, text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_shop_user(text, text, text, text, text, text) TO anon;

REVOKE ALL ON FUNCTION public.admin_update_shop_user(text, text, uuid, boolean, text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_shop_user(text, text, uuid, boolean, text) TO anon;
