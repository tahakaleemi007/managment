import { sanitizeBarcode, sanitizeText } from '@/lib/productValidation';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import type {
  ExternalProductSuggestion,
  Product,
  ProductWritePayload,
} from '@/types/product';

export class DuplicateBarcodeError extends Error {
  readonly barcode: string;
  readonly existingProduct: Product | null;

  constructor(barcode: string, existingProduct: Product | null = null) {
    super(`Barcode "${barcode}" is already registered.`);
    this.name = 'DuplicateBarcodeError';
    this.barcode = barcode;
    this.existingProduct = existingProduct;
  }
}

export class OfflineDatabaseError extends Error {
  constructor(message = 'You appear to be offline. Connect to the internet to access the product database.') {
    super(message);
    this.name = 'OfflineDatabaseError';
  }
}

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /Failed to fetch|NetworkError|Load failed|fetch failed|network/i.test(msg);
}

function assertOnlineAndConfigured(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new OfflineDatabaseError();
  }
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Database is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.',
    );
  }
}

function normalizeDbRow(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    barcode: String(row.barcode),
    name: String(row.name),
    price: Number(row.price),
    gst_percent: Number(row.gst_percent),
    price_includes_gst: Boolean(row.price_includes_gst),
    category: row.category ? String(row.category) : null,
    brand: row.brand ? String(row.brand) : null,
    variant: row.variant ? String(row.variant) : null,
    sku: row.sku ? String(row.sku) : null,
    hsn_code: row.hsn_code ? String(row.hsn_code) : null,
    cost_price: row.cost_price !== null && row.cost_price !== undefined ? Number(row.cost_price) : null,
    stock_quantity:
      row.stock_quantity !== null && row.stock_quantity !== undefined
        ? Number(row.stock_quantity)
        : null,
    unit: row.unit ? (String(row.unit) as Product['unit']) : null,
    description: row.description ? String(row.description) : null,
    image_url: row.image_url ? String(row.image_url) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function sanitizePayloadForDb(payload: ProductWritePayload): ProductWritePayload {
  return {
    barcode: sanitizeBarcode(payload.barcode),
    name: sanitizeText(payload.name, 100) ?? '',
    price: Math.round((payload.price + Number.EPSILON) * 100) / 100,
    gst_percent: Math.round((payload.gst_percent + Number.EPSILON) * 100) / 100,
    price_includes_gst: Boolean(payload.price_includes_gst),
    category: sanitizeText(payload.category, 60),
    brand: sanitizeText(payload.brand, 80),
    variant: sanitizeText(payload.variant, 80),
    sku: sanitizeText(payload.sku, 64),
    hsn_code: sanitizeText(payload.hsn_code, 20),
    cost_price:
      payload.cost_price !== null
        ? Math.round((payload.cost_price + Number.EPSILON) * 100) / 100
        : null,
    stock_quantity: payload.stock_quantity,
    unit: payload.unit,
    description: sanitizeText(payload.description, 1000),
    image_url: sanitizeText(payload.image_url, 500),
  };
}

export async function getProductByBarcode(rawBarcode: string): Promise<Product | null> {
  const barcode = sanitizeBarcode(rawBarcode);
  if (!barcode) return null;
  assertOnlineAndConfigured();

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('barcode', barcode)
      .maybeSingle();

    if (error) {
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }

    return data ? normalizeDbRow(data as Record<string, unknown>) : null;
  } catch (err) {
    if (err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

export async function listProducts(): Promise<Product[]> {
  assertOnlineAndConfigured();

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1000);

    if (error) {
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }

    return (data ?? []).map((row) => normalizeDbRow(row as Record<string, unknown>));
  } catch (err) {
    if (err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

export async function createProduct(payload: ProductWritePayload): Promise<Product> {
  assertOnlineAndConfigured();
  const clean = sanitizePayloadForDb(payload);

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('products')
      .insert(clean)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        const existing = await getProductByBarcode(clean.barcode).catch(() => null);
        throw new DuplicateBarcodeError(clean.barcode, existing);
      }
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }

    return normalizeDbRow(data as Record<string, unknown>);
  } catch (err) {
    if (err instanceof DuplicateBarcodeError || err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

export async function updateProduct(id: string, payload: ProductWritePayload): Promise<Product> {
  assertOnlineAndConfigured();
  const clean = sanitizePayloadForDb(payload);

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('products')
      .update(clean)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        const existing = await getProductByBarcode(clean.barcode).catch(() => null);
        throw new DuplicateBarcodeError(clean.barcode, existing);
      }
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }

    return normalizeDbRow(data as Record<string, unknown>);
  } catch (err) {
    if (err instanceof DuplicateBarcodeError || err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

export async function deleteProduct(id: string): Promise<void> {
  assertOnlineAndConfigured();

  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) {
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }
  } catch (err) {
    if (err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

export interface CsvImportBatchResult {
  importedCount: number;
  skippedDuplicates: string[];
  failedRows: Array<{ barcode: string; reason: string }>;
}

export async function importProductsBatch(
  rows: ProductWritePayload[],
  onDuplicate: 'skip' | 'update' = 'skip',
): Promise<CsvImportBatchResult> {
  assertOnlineAndConfigured();
  const supabase = getSupabaseClient();

  let importedCount = 0;
  const skippedDuplicates: string[] = [];
  const failedRows: Array<{ barcode: string; reason: string }> = [];

  for (const row of rows) {
    const clean = sanitizePayloadForDb(row);
    try {
      if (onDuplicate === 'update') {
        const { error } = await supabase
          .from('products')
          .upsert(clean, { onConflict: 'barcode' });
        if (error) {
          failedRows.push({ barcode: clean.barcode, reason: error.message });
        } else {
          importedCount += 1;
        }
      } else {
        const { error } = await supabase.from('products').insert(clean);
        if (error) {
          if (error.code === '23505') {
            skippedDuplicates.push(clean.barcode);
          } else {
            failedRows.push({ barcode: clean.barcode, reason: error.message });
          }
        } else {
          importedCount += 1;
        }
      }
    } catch (err) {
      if (isNetworkFailure(err)) throw new OfflineDatabaseError();
      failedRows.push({
        barcode: clean.barcode,
        reason: err instanceof Error ? err.message : 'Unexpected error',
      });
    }
  }

  return { importedCount, skippedDuplicates, failedRows };
}

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export async function uploadProductImage(file: File, barcode: string): Promise<string> {
  assertOnlineAndConfigured();

  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Please upload a JPG, PNG, WebP, or GIF image.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Product image must be 5 MB or smaller.');
  }

  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const safeCode = sanitizeBarcode(barcode).replace(/[^a-zA-Z0-9_-]/g, '_') || 'item';
  const filePath = `${safeCode}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.storage
      .from('product-images')
      .upload(filePath, file, { contentType: file.type, upsert: false });

    if (error) {
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }

    const { data } = supabase.storage.from('product-images').getPublicUrl(filePath);
    return data.publicUrl;
  } catch (err) {
    if (err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

/**
 * Optional, non-blocking Open Food Facts lookup for retail EAN/UPC barcodes.
 * Returns null silently on offline, timeout, or non-matching barcodes.
 */
export async function lookupOpenFoodFacts(
  rawBarcode: string,
  externalSignal?: AbortSignal,
): Promise<ExternalProductSuggestion | null> {
  const barcode = sanitizeBarcode(rawBarcode);
  if (!/^\d{8,14}$/.test(barcode)) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,brands,categories,image_front_small_url`,
      { signal: controller.signal },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      status?: number;
      product?: {
        product_name?: string;
        brands?: string;
        categories?: string;
        image_front_small_url?: string;
      };
    };

    if (json.status !== 1 || !json.product) return null;
    const name = sanitizeText(json.product.product_name, 100) ?? undefined;
    const brand = sanitizeText(json.product.brands?.split(',')[0], 80) ?? undefined;
    const category = sanitizeText(json.product.categories?.split(',')[0], 60) ?? undefined;
    const imageUrl =
      json.product.image_front_small_url && /^https?:\/\//i.test(json.product.image_front_small_url)
        ? json.product.image_front_small_url
        : undefined;

    if (!name && !brand) return null;
    return { source: 'openfoodfacts', name, brand, category, imageUrl };
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}
