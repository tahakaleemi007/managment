-- Migration: Create products inventory table, server-side sanitization/validation trigger, RLS policies, and product-images storage bucket

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barcode text NOT NULL,
  name text NOT NULL,
  price numeric(12, 2) NOT NULL,
  gst_percent numeric(5, 2) NOT NULL,
  price_includes_gst boolean NOT NULL DEFAULT true,
  category text,
  brand text,
  variant text,
  sku text,
  hsn_code text,
  cost_price numeric(12, 2),
  stock_quantity numeric(12, 3),
  unit text,
  description text,
  image_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT products_barcode_len_chk CHECK (char_length(barcode) BETWEEN 1 AND 128),
  CONSTRAINT products_name_len_chk CHECK (char_length(name) BETWEEN 2 AND 100),
  CONSTRAINT products_price_pos_chk CHECK (price > 0 AND price <= 999999999.99),
  CONSTRAINT products_gst_range_chk CHECK (gst_percent >= 0 AND gst_percent <= 100),
  CONSTRAINT products_cost_price_chk CHECK (cost_price IS NULL OR (cost_price >= 0 AND cost_price <= 999999999.99)),
  CONSTRAINT products_stock_qty_chk CHECK (stock_quantity IS NULL OR stock_quantity >= 0),
  CONSTRAINT products_unit_chk CHECK (unit IS NULL OR unit IN ('pcs', 'kg', 'litre', 'pair'))
);

CREATE UNIQUE INDEX IF NOT EXISTS products_barcode_uidx ON public.products (barcode);
CREATE INDEX IF NOT EXISTS products_updated_at_idx ON public.products (updated_at DESC);
CREATE INDEX IF NOT EXISTS products_category_idx ON public.products (category) WHERE category IS NOT NULL;

CREATE OR REPLACE FUNCTION public.sanitize_text_field(val text, max_len integer)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  cleaned text;
BEGIN
  IF val IS NULL THEN
    RETURN NULL;
  END IF;
  cleaned := regexp_replace(val, '[[:cntrl:]]', ' ', 'g');
  cleaned := regexp_replace(cleaned, '<[^>]*>', '', 'g');
  cleaned := btrim(cleaned);
  IF cleaned = '' THEN
    RETURN NULL;
  END IF;
  IF char_length(cleaned) > max_len THEN
    cleaned := left(cleaned, max_len);
  END IF;
  RETURN cleaned;
END;
$$;

CREATE OR REPLACE FUNCTION public.sanitize_and_validate_product()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.barcode := public.sanitize_text_field(NEW.barcode, 128);
  NEW.name := public.sanitize_text_field(NEW.name, 100);
  NEW.category := public.sanitize_text_field(NEW.category, 60);
  NEW.brand := public.sanitize_text_field(NEW.brand, 80);
  NEW.variant := public.sanitize_text_field(NEW.variant, 80);
  NEW.sku := public.sanitize_text_field(NEW.sku, 64);
  NEW.hsn_code := public.sanitize_text_field(NEW.hsn_code, 20);
  NEW.unit := public.sanitize_text_field(NEW.unit, 16);
  NEW.description := public.sanitize_text_field(NEW.description, 1000);
  NEW.image_url := public.sanitize_text_field(NEW.image_url, 500);

  IF NEW.barcode IS NULL OR char_length(NEW.barcode) < 1 THEN
    RAISE EXCEPTION 'Barcode is required.' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.name IS NULL OR char_length(NEW.name) < 2 OR char_length(NEW.name) > 100 THEN
    RAISE EXCEPTION 'Product name must be between 2 and 100 characters.' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.price IS NULL OR NEW.price <= 0 OR NEW.price <> round(NEW.price, 2) THEN
    RAISE EXCEPTION 'Price must be greater than 0 with at most 2 decimal places.' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.gst_percent IS NULL OR NEW.gst_percent < 0 OR NEW.gst_percent > 100 OR NEW.gst_percent <> round(NEW.gst_percent, 2) THEN
    RAISE EXCEPTION 'GST percentage must be between 0 and 100 with at most 2 decimal places.' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.cost_price IS NOT NULL AND (NEW.cost_price < 0 OR NEW.cost_price <> round(NEW.cost_price, 2)) THEN
    RAISE EXCEPTION 'Cost price must be 0 or greater with at most 2 decimal places.' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.stock_quantity IS NOT NULL AND NEW.stock_quantity < 0 THEN
    RAISE EXCEPTION 'Stock quantity cannot be negative.' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.unit IS NOT NULL AND NEW.unit NOT IN ('pcs', 'kg', 'litre', 'pair') THEN
    RAISE EXCEPTION 'Unit must be one of: pcs, kg, litre, pair.' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.image_url IS NOT NULL AND NEW.image_url !~ '^https?://' THEN
    RAISE EXCEPTION 'Image URL must start with http:// or https://.' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.created_at := OLD.created_at;
    NEW.updated_at := now();
  ELSE
    NEW.created_at := COALESCE(NEW.created_at, now());
    NEW.updated_at := COALESCE(NEW.updated_at, now());
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_products_sanitize_validate
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.sanitize_and_validate_product();

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO anon, authenticated;

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Shop products select"
  ON public.products
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Shop products insert"
  ON public.products
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    char_length(btrim(barcode)) BETWEEN 1 AND 128
    AND char_length(btrim(name)) BETWEEN 2 AND 100
    AND price > 0
    AND gst_percent >= 0
    AND gst_percent <= 100
  );

CREATE POLICY "Shop products update"
  ON public.products
  FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (
    char_length(btrim(barcode)) BETWEEN 1 AND 128
    AND char_length(btrim(name)) BETWEEN 2 AND 100
    AND price > 0
    AND gst_percent >= 0
    AND gst_percent <= 100
  );

CREATE POLICY "Shop products delete"
  ON public.products
  FOR DELETE
  TO anon, authenticated
  USING (true);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Product images public read"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'product-images');

CREATE POLICY "Product images upload"
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'product-images');

CREATE POLICY "Product images update"
  ON storage.objects
  FOR UPDATE
  TO anon, authenticated
  USING (bucket_id = 'product-images')
  WITH CHECK (bucket_id = 'product-images');

CREATE POLICY "Product images delete"
  ON storage.objects
  FOR DELETE
  TO anon, authenticated
  USING (bucket_id = 'product-images');
