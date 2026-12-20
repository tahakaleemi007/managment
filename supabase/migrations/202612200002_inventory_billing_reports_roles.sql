-- Migration 2: Inventory management, stock ledger, persistent GST billing, returns/credit notes, audit log, and Admin/Staff accounts

-- 1. Extend products for low-stock alerts and grouped variants
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS low_stock_threshold numeric(12, 3) NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS parent_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL;

ALTER TABLE public.products
  ADD CONSTRAINT products_low_stock_threshold_chk CHECK (low_stock_threshold >= 0);

CREATE INDEX IF NOT EXISTS products_parent_product_idx
  ON public.products (parent_product_id)
  WHERE parent_product_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS products_low_stock_idx
  ON public.products (stock_quantity, low_stock_threshold)
  WHERE stock_quantity IS NOT NULL;

-- 2. Append-only stock ledger
CREATE TABLE IF NOT EXISTS public.stock_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  movement_type text NOT NULL CHECK (movement_type IN ('sale', 'sale_cancel', 'stock_in', 'adjustment', 'return', 'stock_take')),
  quantity_delta numeric(12, 3) NOT NULL CHECK (quantity_delta <> 0),
  balance_before numeric(12, 3) NOT NULL,
  balance_after numeric(12, 3) NOT NULL CHECK (balance_after >= 0),
  unit_cost numeric(12, 2),
  supplier text,
  reason text,
  reference_type text,
  reference_id text,
  actor_name text NOT NULL DEFAULT 'Owner',
  actor_role text NOT NULL DEFAULT 'admin' CHECK (actor_role IN ('admin', 'staff')),
  movement_date timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stock_ledger_product_date_idx ON public.stock_ledger (product_id, movement_date DESC);
CREATE INDEX IF NOT EXISTS stock_ledger_date_idx ON public.stock_ledger (movement_date DESC);
CREATE INDEX IF NOT EXISTS stock_ledger_type_idx ON public.stock_ledger (movement_type);

-- 3. Persistent bills & snapshot bill items (soft-cancel only)
CREATE TABLE IF NOT EXISTS public.bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'finalized' CHECK (status IN ('finalized', 'cancelled')),
  payment_mode text NOT NULL CHECK (payment_mode IN ('cash', 'upi', 'card', 'credit')),
  supply_type text NOT NULL DEFAULT 'intra' CHECK (supply_type IN ('intra', 'inter')),
  customer_name text,
  customer_phone text,
  taxable_total numeric(12, 2) NOT NULL CHECK (taxable_total >= 0),
  cgst_total numeric(12, 2) NOT NULL DEFAULT 0 CHECK (cgst_total >= 0),
  sgst_total numeric(12, 2) NOT NULL DEFAULT 0 CHECK (sgst_total >= 0),
  igst_total numeric(12, 2) NOT NULL DEFAULT 0 CHECK (igst_total >= 0),
  gst_total numeric(12, 2) NOT NULL CHECK (gst_total >= 0),
  grand_total numeric(12, 2) NOT NULL CHECK (grand_total >= 0),
  cancel_reason text,
  cancelled_by text,
  cancelled_at timestamptz,
  created_by text NOT NULL DEFAULT 'Owner',
  created_by_role text NOT NULL DEFAULT 'admin' CHECK (created_by_role IN ('admin', 'staff')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bills_created_at_idx ON public.bills (created_at DESC);
CREATE INDEX IF NOT EXISTS bills_status_date_idx ON public.bills (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.bill_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES public.bills(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  barcode text NOT NULL,
  product_name text NOT NULL,
  category text,
  variant text,
  hsn_code text,
  unit_price numeric(12, 2) NOT NULL,
  cost_price_snapshot numeric(12, 2),
  gst_percent numeric(5, 2) NOT NULL,
  price_includes_gst boolean NOT NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  returned_quantity numeric(12, 3) NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0 AND returned_quantity <= quantity),
  deducted_quantity numeric(12, 3) NOT NULL DEFAULT 0 CHECK (deducted_quantity >= 0),
  taxable_amount numeric(12, 2) NOT NULL,
  cgst_amount numeric(12, 2) NOT NULL DEFAULT 0,
  sgst_amount numeric(12, 2) NOT NULL DEFAULT 0,
  igst_amount numeric(12, 2) NOT NULL DEFAULT 0,
  gst_amount numeric(12, 2) NOT NULL,
  line_total numeric(12, 2) NOT NULL
);

CREATE INDEX IF NOT EXISTS bill_items_bill_id_idx ON public.bill_items (bill_id);
CREATE INDEX IF NOT EXISTS bill_items_product_id_idx ON public.bill_items (product_id);

-- 4. Returns & credit notes
CREATE TABLE IF NOT EXISTS public.credit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number text NOT NULL UNIQUE,
  bill_id uuid NOT NULL REFERENCES public.bills(id) ON DELETE RESTRICT,
  invoice_number text NOT NULL,
  reason text NOT NULL,
  taxable_total numeric(12, 2) NOT NULL CHECK (taxable_total >= 0),
  gst_total numeric(12, 2) NOT NULL CHECK (gst_total >= 0),
  grand_total numeric(12, 2) NOT NULL CHECK (grand_total >= 0),
  created_by text NOT NULL DEFAULT 'Owner',
  created_by_role text NOT NULL DEFAULT 'admin' CHECK (created_by_role IN ('admin', 'staff')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS credit_notes_bill_id_idx ON public.credit_notes (bill_id);
CREATE INDEX IF NOT EXISTS credit_notes_created_at_idx ON public.credit_notes (created_at DESC);

CREATE TABLE IF NOT EXISTS public.credit_note_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_id uuid NOT NULL REFERENCES public.credit_notes(id) ON DELETE RESTRICT,
  bill_item_id uuid NOT NULL REFERENCES public.bill_items(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  barcode text NOT NULL,
  product_name text NOT NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  gst_percent numeric(5, 2) NOT NULL,
  taxable_amount numeric(12, 2) NOT NULL,
  gst_amount numeric(12, 2) NOT NULL,
  line_total numeric(12, 2) NOT NULL
);

CREATE INDEX IF NOT EXISTS credit_note_items_cn_id_idx ON public.credit_note_items (credit_note_id);

-- 5. Append-only audit logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  actor_name text NOT NULL DEFAULT 'Owner',
  actor_role text NOT NULL DEFAULT 'admin' CHECK (actor_role IN ('admin', 'staff')),
  summary text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON public.audit_logs (created_at DESC);

-- 6. Shop user accounts (Admin / Staff)
CREATE TABLE IF NOT EXISTS public.shop_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  display_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'staff')),
  passcode_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Immutability guards (append-only ledger & audit, no hard-delete bills)
CREATE OR REPLACE FUNCTION public.prevent_mutation_trigger()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION '% records are immutable and cannot be %.', TG_TABLE_NAME, lower(TG_OP)
    USING ERRCODE = 'check_violation';
END;
$$;

CREATE OR REPLACE TRIGGER trg_stock_ledger_immutable
  BEFORE UPDATE OR DELETE ON public.stock_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_mutation_trigger();

CREATE OR REPLACE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_mutation_trigger();

CREATE OR REPLACE TRIGGER trg_bills_no_delete
  BEFORE DELETE ON public.bills
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_mutation_trigger();

-- 8. Atomic stock movement RPC (stock_in, adjustment, stock_take)
CREATE OR REPLACE FUNCTION public.record_stock_movement(
  p_product_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_reason text DEFAULT NULL,
  p_supplier text DEFAULT NULL,
  p_unit_cost numeric DEFAULT NULL,
  p_movement_date timestamptz DEFAULT now(),
  p_actor_name text DEFAULT 'Owner',
  p_actor_role text DEFAULT 'admin'
)
RETURNS public.stock_ledger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_prod public.products;
  v_before numeric(12, 3);
  v_after numeric(12, 3);
  v_delta numeric(12, 3);
  v_clean_reason text;
  v_clean_supplier text;
  v_clean_actor text;
  v_ledger public.stock_ledger;
BEGIN
  IF p_actor_role NOT IN ('admin', 'staff') THEN
    RAISE EXCEPTION 'Invalid actor role.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_movement_type IN ('adjustment', 'stock_take') AND p_actor_role <> 'admin' THEN
    RAISE EXCEPTION 'Only Admin can perform stock adjustments or stock-take corrections.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_clean_reason := public.sanitize_text_field(p_reason, 300);
  v_clean_supplier := public.sanitize_text_field(p_supplier, 120);
  v_clean_actor := COALESCE(public.sanitize_text_field(p_actor_name, 80), 'Owner');

  IF p_movement_type = 'adjustment' AND v_clean_reason IS NULL THEN
    RAISE EXCEPTION 'A reason is required for stock adjustments.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_prod
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.' USING ERRCODE = 'no_data_found';
  END IF;

  v_before := COALESCE(v_prod.stock_quantity, 0);

  IF p_movement_type = 'stock_in' THEN
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
      RAISE EXCEPTION 'Stock In quantity must be greater than 0.' USING ERRCODE = 'check_violation';
    END IF;
    v_delta := round(p_quantity, 3);
    v_after := v_before + v_delta;
  ELSIF p_movement_type = 'adjustment' THEN
    IF p_quantity IS NULL OR p_quantity = 0 THEN
      RAISE EXCEPTION 'Adjustment quantity cannot be 0.' USING ERRCODE = 'check_violation';
    END IF;
    v_delta := round(p_quantity, 3);
    v_after := v_before + v_delta;
    IF v_after < 0 THEN
      RAISE EXCEPTION 'Stock cannot drop below 0 (current: %).', v_before USING ERRCODE = 'check_violation';
    END IF;
  ELSIF p_movement_type = 'stock_take' THEN
    IF p_quantity IS NULL OR p_quantity < 0 THEN
      RAISE EXCEPTION 'Counted physical stock cannot be negative.' USING ERRCODE = 'check_violation';
    END IF;
    v_after := round(p_quantity, 3);
    v_delta := v_after - v_before;
    IF v_delta = 0 THEN
      RAISE EXCEPTION 'Physical count matches system stock (%). No change needed.', v_before USING ERRCODE = 'check_violation';
    END IF;
    v_clean_reason := COALESCE(v_clean_reason, 'Stock-take physical count correction');
  ELSE
    RAISE EXCEPTION 'Unsupported movement type: %', p_movement_type USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.products
  SET
    stock_quantity = v_after,
    cost_price = CASE
      WHEN p_movement_type = 'stock_in' AND p_unit_cost IS NOT NULL AND p_unit_cost >= 0
        THEN round(p_unit_cost, 2)
      ELSE cost_price
    END
  WHERE id = p_product_id;

  INSERT INTO public.stock_ledger (
    product_id, movement_type, quantity_delta, balance_before, balance_after,
    unit_cost, supplier, reason, reference_type, reference_id,
    actor_name, actor_role, movement_date
  )
  VALUES (
    p_product_id, p_movement_type, v_delta, v_before, v_after,
    CASE WHEN p_unit_cost IS NOT NULL AND p_unit_cost >= 0 THEN round(p_unit_cost, 2) ELSE NULL END,
    v_clean_supplier, v_clean_reason, p_movement_type, NULL,
    v_clean_actor, p_actor_role, COALESCE(p_movement_date, now())
  )
  RETURNING * INTO v_ledger;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_name, actor_role, summary, metadata)
  VALUES (
    p_movement_type,
    'product',
    p_product_id::text,
    v_clean_actor,
    p_actor_role,
    format('%s on %s: %s -> %s (%s)', p_movement_type, v_prod.name, v_before, v_after, COALESCE(v_clean_reason, v_clean_supplier, 'recorded')),
    jsonb_build_object(
      'barcode', v_prod.barcode,
      'before', v_before,
      'after', v_after,
      'delta', v_delta,
      'reason', v_clean_reason,
      'supplier', v_clean_supplier
    )
  );

  RETURN v_ledger;
END;
$$;

-- 9. Atomic finalize_bill RPC (computes & validates stock + snapshots price/cost/GST + deducts stock)
CREATE OR REPLACE FUNCTION public.finalize_bill(
  p_items jsonb,
  p_payment_mode text,
  p_supply_type text DEFAULT 'intra',
  p_customer_name text DEFAULT NULL,
  p_customer_phone text DEFAULT NULL,
  p_allow_oversell boolean DEFAULT false,
  p_actor_name text DEFAULT 'Owner',
  p_actor_role text DEFAULT 'admin'
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_item jsonb;
  v_prod public.products;
  v_qty numeric(12, 3);
  v_before numeric(12, 3);
  v_after numeric(12, 3);
  v_deducted numeric(12, 3);
  v_raw_base numeric;
  v_raw_total numeric;
  v_line_taxable numeric(12, 2);
  v_line_total numeric(12, 2);
  v_line_gst numeric(12, 2);
  v_line_cgst numeric(12, 2);
  v_line_sgst numeric(12, 2);
  v_line_igst numeric(12, 2);
  v_sum_raw_base numeric := 0;
  v_sum_raw_total numeric := 0;
  v_bill_taxable numeric(12, 2);
  v_bill_total numeric(12, 2);
  v_bill_gst numeric(12, 2);
  v_bill_cgst numeric(12, 2);
  v_bill_sgst numeric(12, 2);
  v_bill_igst numeric(12, 2);
  v_bill_id uuid;
  v_invoice_no text;
  v_clean_actor text;
  v_clean_cust text;
  v_clean_phone text;
  v_override_used boolean := false;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Bill must include at least one item.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_payment_mode NOT IN ('cash', 'upi', 'card', 'credit') THEN
    RAISE EXCEPTION 'Invalid payment mode.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_supply_type NOT IN ('intra', 'inter') THEN
    RAISE EXCEPTION 'Invalid supply type.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_allow_oversell AND p_actor_role <> 'admin' THEN
    RAISE EXCEPTION 'Only Admin can override insufficient stock.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_clean_actor := COALESCE(public.sanitize_text_field(p_actor_name, 80), 'Owner');
  v_clean_cust := public.sanitize_text_field(p_customer_name, 100);
  v_clean_phone := public.sanitize_text_field(p_customer_phone, 24);
  v_invoice_no := 'INV-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.bills (
    invoice_number, status, payment_mode, supply_type, customer_name, customer_phone,
    taxable_total, cgst_total, sgst_total, igst_total, gst_total, grand_total,
    created_by, created_by_role
  )
  VALUES (
    v_invoice_no, 'finalized', p_payment_mode, p_supply_type, v_clean_cust, v_clean_phone,
    0, 0, 0, 0, 0, 0,
    v_clean_actor, p_actor_role
  )
  RETURNING id INTO v_bill_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := round((v_item->>'quantity')::numeric, 3);
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than 0.' USING ERRCODE = 'check_violation';
    END IF;

    SELECT * INTO v_prod
    FROM public.products
    WHERE id = (v_item->>'product_id')::uuid
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product not found for billing.' USING ERRCODE = 'no_data_found';
    END IF;

    v_before := COALESCE(v_prod.stock_quantity, 0);
    IF v_before < v_qty THEN
      IF NOT p_allow_oversell THEN
        RAISE EXCEPTION 'INSUFFICIENT_STOCK:%:available=%:requested=%', v_prod.name, v_before, v_qty
          USING ERRCODE = 'check_violation';
      END IF;
      v_override_used := true;
      v_deducted := v_before;
      v_after := 0;
    ELSE
      v_deducted := v_qty;
      v_after := v_before - v_qty;
    END IF;

    IF v_prod.price_includes_gst THEN
      v_raw_base := CASE WHEN v_prod.gst_percent = 0 THEN v_prod.price ELSE v_prod.price / (1 + v_prod.gst_percent / 100.0) END;
      v_raw_total := v_prod.price;
    ELSE
      v_raw_base := v_prod.price;
      v_raw_total := v_prod.price * (1 + v_prod.gst_percent / 100.0);
    END IF;

    v_sum_raw_base := v_sum_raw_base + (v_raw_base * v_qty);
    v_sum_raw_total := v_sum_raw_total + (v_raw_total * v_qty);

    v_line_total := round(v_raw_total * v_qty, 2);
    v_line_taxable := round(v_raw_base * v_qty, 2);
    v_line_gst := round(v_line_total - v_line_taxable, 2);

    IF p_supply_type = 'intra' THEN
      v_line_cgst := round(v_line_gst / 2.0, 2);
      v_line_sgst := v_line_gst - v_line_cgst;
      v_line_igst := 0;
    ELSE
      v_line_cgst := 0;
      v_line_sgst := 0;
      v_line_igst := v_line_gst;
    END IF;

    INSERT INTO public.bill_items (
      bill_id, product_id, barcode, product_name, category, variant, hsn_code,
      unit_price, cost_price_snapshot, gst_percent, price_includes_gst,
      quantity, returned_quantity, deducted_quantity,
      taxable_amount, cgst_amount, sgst_amount, igst_amount, gst_amount, line_total
    )
    VALUES (
      v_bill_id, v_prod.id, v_prod.barcode, v_prod.name, v_prod.category, v_prod.variant, v_prod.hsn_code,
      v_prod.price, v_prod.cost_price, v_prod.gst_percent, v_prod.price_includes_gst,
      v_qty, 0, v_deducted,
      v_line_taxable, v_line_cgst, v_line_sgst, v_line_igst, v_line_gst, v_line_total
    );

    UPDATE public.products
    SET stock_quantity = v_after
    WHERE id = v_prod.id;

    IF v_deducted > 0 THEN
      INSERT INTO public.stock_ledger (
        product_id, movement_type, quantity_delta, balance_before, balance_after,
        reason, reference_type, reference_id, actor_name, actor_role
      )
      VALUES (
        v_prod.id, 'sale', -v_deducted, v_before, v_after,
        CASE WHEN v_deducted < v_qty THEN format('Sale with admin oversell override (sold %s, deducted %s)', v_qty, v_deducted) ELSE 'Sale' END,
        'bill', v_invoice_no, v_clean_actor, p_actor_role
      );
    END IF;
  END LOOP;

  v_bill_total := round(v_sum_raw_total, 2);
  v_bill_taxable := round(v_sum_raw_base, 2);
  v_bill_gst := round(v_bill_total - v_bill_taxable, 2);

  IF p_supply_type = 'intra' THEN
    v_bill_cgst := round(v_bill_gst / 2.0, 2);
    v_bill_sgst := v_bill_gst - v_bill_cgst;
    v_bill_igst := 0;
  ELSE
    v_bill_cgst := 0;
    v_bill_sgst := 0;
    v_bill_igst := v_bill_gst;
  END IF;

  UPDATE public.bills
  SET
    taxable_total = v_bill_taxable,
    cgst_total = v_bill_cgst,
    sgst_total = v_bill_sgst,
    igst_total = v_bill_igst,
    gst_total = v_bill_gst,
    grand_total = v_bill_total
  WHERE id = v_bill_id;

  IF v_override_used THEN
    INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_name, actor_role, summary, metadata)
    VALUES (
      'oversell_override',
      'bill',
      v_bill_id::text,
      v_clean_actor,
      p_actor_role,
      format('Admin oversell override on invoice %s', v_invoice_no),
      jsonb_build_object('invoice_number', v_invoice_no, 'grand_total', v_bill_total)
    );
  END IF;

  RETURN jsonb_build_object('id', v_bill_id, 'invoice_number', v_invoice_no, 'grand_total', v_bill_total);
END;
$$;

-- 10. Atomic cancel_bill RPC (soft-cancel with reason + exact stock restoration)
CREATE OR REPLACE FUNCTION public.cancel_bill(
  p_bill_id uuid,
  p_reason text,
  p_actor_name text DEFAULT 'Owner',
  p_actor_role text DEFAULT 'admin'
)
RETURNS public.bills
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_item public.bill_items;
  v_prod public.products;
  v_before numeric(12, 3);
  v_after numeric(12, 3);
  v_restore numeric(12, 3);
  v_clean_reason text;
  v_clean_actor text;
BEGIN
  IF p_actor_role <> 'admin' THEN
    RAISE EXCEPTION 'Only Admin can cancel finalized bills.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_clean_reason := public.sanitize_text_field(p_reason, 300);
  IF v_clean_reason IS NULL THEN
    RAISE EXCEPTION 'A cancellation reason is required.' USING ERRCODE = 'check_violation';
  END IF;
  v_clean_actor := COALESCE(public.sanitize_text_field(p_actor_name, 80), 'Owner');

  SELECT * INTO v_bill
  FROM public.bills
  WHERE id = p_bill_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bill not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_bill.status = 'cancelled' THEN
    RAISE EXCEPTION 'Bill % is already cancelled.', v_bill.invoice_number USING ERRCODE = 'check_violation';
  END IF;

  FOR v_item IN SELECT * FROM public.bill_items WHERE bill_id = p_bill_id
  LOOP
    v_restore := GREATEST(0, v_item.deducted_quantity - v_item.returned_quantity);
    IF v_restore > 0 THEN
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = v_item.product_id
      FOR UPDATE;

      v_before := COALESCE(v_prod.stock_quantity, 0);
      v_after := v_before + v_restore;

      UPDATE public.products
      SET stock_quantity = v_after
      WHERE id = v_item.product_id;

      INSERT INTO public.stock_ledger (
        product_id, movement_type, quantity_delta, balance_before, balance_after,
        reason, reference_type, reference_id, actor_name, actor_role
      )
      VALUES (
        v_item.product_id, 'sale_cancel', v_restore, v_before, v_after,
        v_clean_reason, 'bill', v_bill.invoice_number, v_clean_actor, p_actor_role
      );
    END IF;
  END LOOP;

  UPDATE public.bills
  SET
    status = 'cancelled',
    cancel_reason = v_clean_reason,
    cancelled_by = v_clean_actor,
    cancelled_at = now()
  WHERE id = p_bill_id
  RETURNING * INTO v_bill;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_name, actor_role, summary, metadata)
  VALUES (
    'bill_cancel',
    'bill',
    p_bill_id::text,
    v_clean_actor,
    p_actor_role,
    format('Cancelled %s: %s', v_bill.invoice_number, v_clean_reason),
    jsonb_build_object('invoice_number', v_bill.invoice_number, 'reason', v_clean_reason, 'grand_total', v_bill.grand_total)
  );

  RETURN v_bill;
END;
$$;

-- 11. Atomic process_bill_return RPC (returns items to stock + generates credit note)
CREATE OR REPLACE FUNCTION public.process_bill_return(
  p_bill_id uuid,
  p_items jsonb,
  p_reason text,
  p_actor_name text DEFAULT 'Owner',
  p_actor_role text DEFAULT 'admin'
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_bill public.bills;
  v_req jsonb;
  v_bill_item public.bill_items;
  v_prod public.products;
  v_ret_qty numeric(12, 3);
  v_remaining numeric(12, 3);
  v_before numeric(12, 3);
  v_after numeric(12, 3);
  v_unit_taxable numeric;
  v_unit_total numeric;
  v_line_taxable numeric(12, 2);
  v_line_total numeric(12, 2);
  v_line_gst numeric(12, 2);
  v_sum_taxable numeric(12, 2) := 0;
  v_sum_total numeric(12, 2) := 0;
  v_sum_gst numeric(12, 2) := 0;
  v_cn_id uuid;
  v_cn_no text;
  v_clean_reason text;
  v_clean_actor text;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Select at least one item to return.' USING ERRCODE = 'check_violation';
  END IF;

  v_clean_reason := public.sanitize_text_field(p_reason, 300);
  IF v_clean_reason IS NULL THEN
    RAISE EXCEPTION 'Return reason is required.' USING ERRCODE = 'check_violation';
  END IF;
  v_clean_actor := COALESCE(public.sanitize_text_field(p_actor_name, 80), 'Owner');

  SELECT * INTO v_bill FROM public.bills WHERE id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original invoice not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_bill.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot process return for a cancelled invoice.' USING ERRCODE = 'check_violation';
  END IF;

  v_cn_no := 'CN-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.credit_notes (
    credit_note_number, bill_id, invoice_number, reason,
    taxable_total, gst_total, grand_total, created_by, created_by_role
  )
  VALUES (
    v_cn_no, v_bill.id, v_bill.invoice_number, v_clean_reason,
    0, 0, 0, v_clean_actor, p_actor_role
  )
  RETURNING id INTO v_cn_id;

  FOR v_req IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_ret_qty := round((v_req->>'quantity')::numeric, 3);
    IF v_ret_qty IS NULL OR v_ret_qty <= 0 THEN
      RAISE EXCEPTION 'Return quantity must be greater than 0.' USING ERRCODE = 'check_violation';
    END IF;

    SELECT * INTO v_bill_item
    FROM public.bill_items
    WHERE id = (v_req->>'bill_item_id')::uuid AND bill_id = p_bill_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invoice line item not found.' USING ERRCODE = 'no_data_found';
    END IF;

    v_remaining := v_bill_item.quantity - v_bill_item.returned_quantity;
    IF v_ret_qty > v_remaining THEN
      RAISE EXCEPTION 'Cannot return % of % (only % remaining returnable).', v_ret_qty, v_bill_item.product_name, v_remaining
        USING ERRCODE = 'check_violation';
    END IF;

    v_unit_taxable := v_bill_item.taxable_amount / v_bill_item.quantity;
    v_unit_total := v_bill_item.line_total / v_bill_item.quantity;
    v_line_taxable := round(v_unit_taxable * v_ret_qty, 2);
    v_line_total := round(v_unit_total * v_ret_qty, 2);
    v_line_gst := round(v_line_total - v_line_taxable, 2);

    v_sum_taxable := v_sum_taxable + v_line_taxable;
    v_sum_total := v_sum_total + v_line_total;
    v_sum_gst := v_sum_gst + v_line_gst;

    UPDATE public.bill_items
    SET returned_quantity = returned_quantity + v_ret_qty
    WHERE id = v_bill_item.id;

    SELECT * INTO v_prod FROM public.products WHERE id = v_bill_item.product_id FOR UPDATE;
    v_before := COALESCE(v_prod.stock_quantity, 0);
    v_after := v_before + v_ret_qty;

    UPDATE public.products
    SET stock_quantity = v_after
    WHERE id = v_prod.id;

    INSERT INTO public.stock_ledger (
      product_id, movement_type, quantity_delta, balance_before, balance_after,
      reason, reference_type, reference_id, actor_name, actor_role
    )
    VALUES (
      v_prod.id, 'return', v_ret_qty, v_before, v_after,
      v_clean_reason, 'credit_note', v_cn_no, v_clean_actor, p_actor_role
    );

    INSERT INTO public.credit_note_items (
      credit_note_id, bill_item_id, product_id, barcode, product_name,
      quantity, gst_percent, taxable_amount, gst_amount, line_total
    )
    VALUES (
      v_cn_id, v_bill_item.id, v_prod.id, v_bill_item.barcode, v_bill_item.product_name,
      v_ret_qty, v_bill_item.gst_percent, v_line_taxable, v_line_gst, v_line_total
    );
  END LOOP;

  UPDATE public.credit_notes
  SET taxable_total = v_sum_taxable, gst_total = v_sum_gst, grand_total = v_sum_total
  WHERE id = v_cn_id;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_name, actor_role, summary, metadata)
  VALUES (
    'return_credit_note',
    'credit_note',
    v_cn_id::text,
    v_clean_actor,
    p_actor_role,
    format('Credit note %s for %s (%s)', v_cn_no, v_bill.invoice_number, v_clean_reason),
    jsonb_build_object('credit_note_number', v_cn_no, 'invoice_number', v_bill.invoice_number, 'grand_total', v_sum_total)
  );

  RETURN jsonb_build_object('id', v_cn_id, 'credit_note_number', v_cn_no, 'grand_total', v_sum_total);
END;
$$;

-- 12. Auth RPCs for Admin / Staff login (never exposes passcode_hash)
CREATE OR REPLACE FUNCTION public.bootstrap_shop_account(
  p_username text,
  p_display_name text,
  p_passcode text,
  p_role text DEFAULT 'admin'
)
RETURNS TABLE (id uuid, username text, display_name text, role text, active boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer;
  v_clean_user text;
  v_clean_name text;
BEGIN
  SELECT count(*) INTO v_count FROM public.shop_users;
  IF v_count > 0 THEN
    RAISE EXCEPTION 'Shop accounts already initialized. Sign in as Admin to add more users.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_role <> 'admin' THEN
    RAISE EXCEPTION 'First account must be Admin.' USING ERRCODE = 'check_violation';
  END IF;

  v_clean_user := lower(COALESCE(public.sanitize_text_field(p_username, 40), ''));
  v_clean_name := COALESCE(public.sanitize_text_field(p_display_name, 80), '');

  IF char_length(v_clean_user) < 2 OR char_length(v_clean_name) < 2 THEN
    RAISE EXCEPTION 'Username and display name must be at least 2 characters.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_passcode IS NULL OR char_length(p_passcode) < 4 THEN
    RAISE EXCEPTION 'PIN / passcode must be at least 4 characters.' USING ERRCODE = 'check_violation';
  END IF;

  RETURN QUERY
  INSERT INTO public.shop_users (username, display_name, role, passcode_hash)
  VALUES (v_clean_user, v_clean_name, 'admin', extensions.crypt(p_passcode, extensions.gen_salt('bf')))
  RETURNING shop_users.id, shop_users.username, shop_users.display_name, shop_users.role, shop_users.active;
END;
$$;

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
    AND u.active = true
    AND u.passcode_hash = extensions.crypt(COALESCE(p_passcode, ''), u.passcode_hash);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_create_shop_user(
  p_admin_username text,
  p_admin_passcode text,
  p_new_username text,
  p_new_display_name text,
  p_new_passcode text,
  p_new_role text
)
RETURNS TABLE (id uuid, username text, display_name text, role text, active boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin public.shop_users;
  v_clean_user text;
  v_clean_name text;
BEGIN
  SELECT * INTO v_admin
  FROM public.shop_users
  WHERE username = lower(COALESCE(public.sanitize_text_field(p_admin_username, 40), ''))
    AND role = 'admin'
    AND active = true
    AND passcode_hash = extensions.crypt(COALESCE(p_admin_passcode, ''), passcode_hash);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Valid Admin credentials required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_new_role NOT IN ('admin', 'staff') THEN
    RAISE EXCEPTION 'Role must be admin or staff.' USING ERRCODE = 'check_violation';
  END IF;

  v_clean_user := lower(COALESCE(public.sanitize_text_field(p_new_username, 40), ''));
  v_clean_name := COALESCE(public.sanitize_text_field(p_new_display_name, 80), '');
  IF char_length(v_clean_user) < 2 OR char_length(v_clean_name) < 2 THEN
    RAISE EXCEPTION 'Username and display name must be at least 2 characters.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_new_passcode IS NULL OR char_length(p_new_passcode) < 4 THEN
    RAISE EXCEPTION 'PIN / passcode must be at least 4 characters.' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_name, actor_role, summary)
  VALUES ('user_created', 'shop_user', v_clean_user, v_admin.display_name, 'admin', format('Created %s user %s', p_new_role, v_clean_name));

  RETURN QUERY
  INSERT INTO public.shop_users (username, display_name, role, passcode_hash)
  VALUES (v_clean_user, v_clean_name, p_new_role, extensions.crypt(p_new_passcode, extensions.gen_salt('bf')))
  RETURNING shop_users.id, shop_users.username, shop_users.display_name, shop_users.role, shop_users.active;
END;
$$;

-- 13. Grants & RLS for new tables
GRANT SELECT, INSERT ON public.stock_ledger TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.bills TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.bill_items TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.credit_notes TO anon, authenticated;
GRANT SELECT, INSERT ON public.credit_note_items TO anon, authenticated;
GRANT SELECT, INSERT ON public.audit_logs TO anon, authenticated;
GRANT SELECT (id, username, display_name, role, active, created_at) ON public.shop_users TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_stock_movement(uuid, text, numeric, text, text, numeric, timestamptz, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_bill(jsonb, text, text, text, text, boolean, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_bill(uuid, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_bill_return(uuid, jsonb, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_shop_account(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_shop_login(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_shop_user(text, text, text, text, text, text) TO anon, authenticated;

ALTER TABLE public.stock_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_note_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Shop ledger read" ON public.stock_ledger FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Shop ledger insert" ON public.stock_ledger FOR INSERT TO anon, authenticated WITH CHECK (quantity_delta <> 0 AND balance_after >= 0);

CREATE POLICY "Shop bills read" ON public.bills FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Shop bills insert" ON public.bills FOR INSERT TO anon, authenticated WITH CHECK (grand_total >= 0);
CREATE POLICY "Shop bills update" ON public.bills FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (status IN ('finalized', 'cancelled'));

CREATE POLICY "Shop bill items read" ON public.bill_items FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Shop bill items insert" ON public.bill_items FOR INSERT TO anon, authenticated WITH CHECK (quantity > 0);
CREATE POLICY "Shop bill items update" ON public.bill_items FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (returned_quantity <= quantity);

CREATE POLICY "Shop credit notes read" ON public.credit_notes FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Shop credit notes insert" ON public.credit_notes FOR INSERT TO anon, authenticated WITH CHECK (grand_total >= 0);
CREATE POLICY "Shop credit notes update" ON public.credit_notes FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (grand_total >= 0);

CREATE POLICY "Shop credit note items read" ON public.credit_note_items FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Shop credit note items insert" ON public.credit_note_items FOR INSERT TO anon, authenticated WITH CHECK (quantity > 0);

CREATE POLICY "Shop audit logs read" ON public.audit_logs FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Shop audit logs insert" ON public.audit_logs FOR INSERT TO anon, authenticated WITH CHECK (char_length(btrim(summary)) > 0);

CREATE POLICY "Shop users public profile read" ON public.shop_users FOR SELECT TO anon, authenticated USING (true);
