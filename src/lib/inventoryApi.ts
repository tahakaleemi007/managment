import { OfflineDatabaseError } from '@/lib/productsApi';
import { sanitizeText } from '@/lib/productValidation';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';
import type {
  AuditLogEntry,
  BillItemRecord,
  BillRecord,
  BillStatus,
  CreditNoteItemRecord,
  CreditNoteRecord,
  PaymentMode,
  StockLedgerEntry,
  StockMovementType,
  SupplyType,
  UserRole,
} from '@/types/inventory';
import type { Product } from '@/types/product';

export class InsufficientStockError extends Error {
  readonly productName: string;
  readonly available: number;
  readonly requested: number;

  constructor(productName: string, available: number, requested: number) {
    super(
      `Insufficient stock for "${productName}" (available: ${available}, requested: ${requested}).`,
    );
    this.name = 'InsufficientStockError';
    this.productName = productName;
    this.available = available;
    this.requested = requested;
  }
}

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /Failed to fetch|NetworkError|Load failed|fetch failed|network/i.test(msg);
}

function assertReady(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new OfflineDatabaseError();
  }
  if (!isSupabaseConfigured()) {
    throw new Error('Database is not configured.');
  }
}

function parseInsufficientStockMessage(message: string): InsufficientStockError | null {
  const m = message.match(/INSUFFICIENT_STOCK:([^:]+):available=([^:]+):requested=([^\s]+)/);
  if (!m) return null;
  return new InsufficientStockError(m[1]!, Number(m[2]), Number(m[3]));
}

export interface ActorContext {
  name: string;
  role: UserRole;
}

export async function finalizeBill(params: {
  items: Array<{ product_id: string; quantity: number }>;
  paymentMode: PaymentMode;
  supplyType: SupplyType;
  customerName?: string;
  customerPhone?: string;
  allowOversell?: boolean;
  actor: ActorContext;
}): Promise<{ id: string; invoice_number: string; grand_total: number }> {
  assertReady();
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('finalize_bill', {
      p_items: params.items,
      p_payment_mode: params.paymentMode,
      p_supply_type: params.supplyType,
      p_customer_name: sanitizeText(params.customerName, 100),
      p_customer_phone: sanitizeText(params.customerPhone, 24),
      p_allow_oversell: Boolean(params.allowOversell),
      p_actor_name: params.actor.name,
      p_actor_role: params.actor.role,
    });

    if (error) {
      const stockErr = parseInsufficientStockMessage(error.message);
      if (stockErr) throw stockErr;
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }

    const res = data as { id: string; invoice_number: string; grand_total: number };
    return {
      id: String(res.id),
      invoice_number: String(res.invoice_number),
      grand_total: Number(res.grand_total),
    };
  } catch (err) {
    if (err instanceof InsufficientStockError || err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

export async function cancelBill(params: {
  billId: string;
  reason: string;
  actor: ActorContext;
}): Promise<void> {
  assertReady();
  const reason = sanitizeText(params.reason, 300);
  if (!reason) {
    throw new Error('Cancellation reason is required.');
  }

  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('cancel_bill', {
      p_bill_id: params.billId,
      p_reason: reason,
      p_actor_name: params.actor.name,
      p_actor_role: params.actor.role,
    });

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

export async function recordStockMovement(params: {
  productId: string;
  movementType: 'stock_in' | 'adjustment' | 'stock_take';
  quantity: number;
  reason?: string;
  supplier?: string;
  unitCost?: number | null;
  movementDate?: string;
  actor: ActorContext;
}): Promise<StockLedgerEntry> {
  assertReady();

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('record_stock_movement', {
      p_product_id: params.productId,
      p_movement_type: params.movementType,
      p_quantity: params.quantity,
      p_reason: sanitizeText(params.reason, 300),
      p_supplier: sanitizeText(params.supplier, 120),
      p_unit_cost: params.unitCost ?? null,
      p_movement_date: params.movementDate || new Date().toISOString(),
      p_actor_name: params.actor.name,
      p_actor_role: params.actor.role,
    });

    if (error) {
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }

    return data as StockLedgerEntry;
  } catch (err) {
    if (err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

export async function processBillReturn(params: {
  billId: string;
  items: Array<{ bill_item_id: string; quantity: number }>;
  reason: string;
  actor: ActorContext;
}): Promise<{ id: string; credit_note_number: string; grand_total: number }> {
  assertReady();
  const reason = sanitizeText(params.reason, 300);
  if (!reason) throw new Error('Return reason is required.');

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('process_bill_return', {
      p_bill_id: params.billId,
      p_items: params.items,
      p_reason: reason,
      p_actor_name: params.actor.name,
      p_actor_role: params.actor.role,
    });

    if (error) {
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }

    const res = data as { id: string; credit_note_number: string; grand_total: number };
    return {
      id: String(res.id),
      credit_note_number: String(res.credit_note_number),
      grand_total: Number(res.grand_total),
    };
  } catch (err) {
    if (err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

function normalizeBillRow(row: Record<string, unknown>): BillRecord {
  const rawItems = Array.isArray(row.bill_items)
    ? (row.bill_items as Array<Record<string, unknown>>)
    : [];

  const items: BillItemRecord[] = rawItems.map((it) => ({
    id: String(it.id),
    bill_id: String(it.bill_id),
    product_id: String(it.product_id),
    barcode: String(it.barcode),
    product_name: String(it.product_name),
    category: it.category ? String(it.category) : null,
    variant: it.variant ? String(it.variant) : null,
    hsn_code: it.hsn_code ? String(it.hsn_code) : null,
    unit_price: Number(it.unit_price),
    cost_price_snapshot:
      it.cost_price_snapshot !== null && it.cost_price_snapshot !== undefined
        ? Number(it.cost_price_snapshot)
        : null,
    gst_percent: Number(it.gst_percent),
    price_includes_gst: Boolean(it.price_includes_gst),
    quantity: Number(it.quantity),
    returned_quantity: Number(it.returned_quantity ?? 0),
    deducted_quantity: Number(it.deducted_quantity ?? 0),
    taxable_amount: Number(it.taxable_amount),
    cgst_amount: Number(it.cgst_amount ?? 0),
    sgst_amount: Number(it.sgst_amount ?? 0),
    igst_amount: Number(it.igst_amount ?? 0),
    gst_amount: Number(it.gst_amount),
    line_total: Number(it.line_total),
  }));

  return {
    id: String(row.id),
    invoice_number: String(row.invoice_number),
    status: String(row.status) as BillStatus,
    payment_mode: String(row.payment_mode) as PaymentMode,
    supply_type: String(row.supply_type) as SupplyType,
    customer_name: row.customer_name ? String(row.customer_name) : null,
    customer_phone: row.customer_phone ? String(row.customer_phone) : null,
    taxable_total: Number(row.taxable_total),
    cgst_total: Number(row.cgst_total ?? 0),
    sgst_total: Number(row.sgst_total ?? 0),
    igst_total: Number(row.igst_total ?? 0),
    gst_total: Number(row.gst_total),
    grand_total: Number(row.grand_total),
    cancel_reason: row.cancel_reason ? String(row.cancel_reason) : null,
    cancelled_by: row.cancelled_by ? String(row.cancelled_by) : null,
    cancelled_at: row.cancelled_at ? String(row.cancelled_at) : null,
    created_by: String(row.created_by),
    created_by_role: String(row.created_by_role) as UserRole,
    created_at: String(row.created_at),
    items,
  };
}

export async function listBills(params?: {
  fromDate?: string;
  toDate?: string;
  status?: BillStatus | 'all';
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ items: BillRecord[]; total: number }> {
  assertReady();
  const page = Math.max(1, params?.page ?? 1);
  const pageSize = Math.min(200, Math.max(1, params?.pageSize ?? 50));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    const supabase = getSupabaseClient();
    let query = supabase
      .from('bills')
      .select('*, bill_items(*)', { count: 'exact' })
      .order('created_at', { ascending: false });

    if (params?.status && params.status !== 'all') {
      query = query.eq('status', params.status);
    }
    if (params?.fromDate) {
      query = query.gte('created_at', `${params.fromDate}T00:00:00.000Z`);
    }
    if (params?.toDate) {
      query = query.lte('created_at', `${params.toDate}T23:59:59.999Z`);
    }
    const cleanSearch = params?.search?.replace(/[%_,()]/g, ' ').trim();
    if (cleanSearch) {
      query = query.or(
        `invoice_number.ilike.%${cleanSearch}%,customer_name.ilike.%${cleanSearch}%,customer_phone.ilike.%${cleanSearch}%`,
      );
    }

    const { data, count, error } = await query.range(from, to);
    if (error) {
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }

    return {
      items: (data ?? []).map((r) => normalizeBillRow(r as Record<string, unknown>)),
      total: count ?? 0,
    };
  } catch (err) {
    if (err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

export async function getBillByInvoiceNumber(invoiceNo: string): Promise<BillRecord | null> {
  assertReady();
  const cleaned = sanitizeText(invoiceNo, 64);
  if (!cleaned) return null;

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('bills')
    .select('*, bill_items(*)')
    .ilike('invoice_number', cleaned)
    .maybeSingle();

  if (error) {
    if (isNetworkFailure(error)) throw new OfflineDatabaseError();
    throw new Error(error.message);
  }
  return data ? normalizeBillRow(data as Record<string, unknown>) : null;
}

export async function listStockLedger(params?: {
  productId?: string;
  movementType?: StockMovementType | 'all';
  page?: number;
  pageSize?: number;
}): Promise<{ items: StockLedgerEntry[]; total: number }> {
  assertReady();
  const page = Math.max(1, params?.page ?? 1);
  const pageSize = Math.min(200, Math.max(1, params?.pageSize ?? 40));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    const supabase = getSupabaseClient();
    let query = supabase
      .from('stock_ledger')
      .select('*, products(name, barcode, variant, unit)', { count: 'exact' })
      .order('movement_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (params?.productId) {
      query = query.eq('product_id', params.productId);
    }
    if (params?.movementType && params.movementType !== 'all') {
      query = query.eq('movement_type', params.movementType);
    }

    const { data, count, error } = await query.range(from, to);
    if (error) {
      if (isNetworkFailure(error)) throw new OfflineDatabaseError();
      throw new Error(error.message);
    }

    const items: StockLedgerEntry[] = (data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      const prod = r.products as Record<string, unknown> | null;
      return {
        id: String(r.id),
        product_id: String(r.product_id),
        movement_type: String(r.movement_type) as StockMovementType,
        quantity_delta: Number(r.quantity_delta),
        balance_before: Number(r.balance_before),
        balance_after: Number(r.balance_after),
        unit_cost:
          r.unit_cost !== null && r.unit_cost !== undefined ? Number(r.unit_cost) : null,
        supplier: r.supplier ? String(r.supplier) : null,
        reason: r.reason ? String(r.reason) : null,
        reference_type: r.reference_type ? String(r.reference_type) : null,
        reference_id: r.reference_id ? String(r.reference_id) : null,
        actor_name: String(r.actor_name),
        actor_role: String(r.actor_role) as UserRole,
        movement_date: String(r.movement_date),
        created_at: String(r.created_at),
        product: prod
          ? {
              name: String(prod.name),
              barcode: String(prod.barcode),
              variant: prod.variant ? String(prod.variant) : null,
              unit: prod.unit ? String(prod.unit) : null,
            }
          : undefined,
      };
    });

    return { items, total: count ?? 0 };
  } catch (err) {
    if (err instanceof OfflineDatabaseError) throw err;
    if (isNetworkFailure(err)) throw new OfflineDatabaseError();
    throw err;
  }
}

export async function listCreditNotes(params?: {
  page?: number;
  pageSize?: number;
}): Promise<{ items: CreditNoteRecord[]; total: number }> {
  assertReady();
  const page = Math.max(1, params?.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 25));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const supabase = getSupabaseClient();
  const { data, count, error } = await supabase
    .from('credit_notes')
    .select('*, credit_note_items(*)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    if (isNetworkFailure(error)) throw new OfflineDatabaseError();
    throw new Error(error.message);
  }

  const items: CreditNoteRecord[] = (data ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    const rawItems = Array.isArray(r.credit_note_items)
      ? (r.credit_note_items as Array<Record<string, unknown>>)
      : [];
    const cnItems: CreditNoteItemRecord[] = rawItems.map((it) => ({
      id: String(it.id),
      credit_note_id: String(it.credit_note_id),
      bill_item_id: String(it.bill_item_id),
      product_id: String(it.product_id),
      barcode: String(it.barcode),
      product_name: String(it.product_name),
      quantity: Number(it.quantity),
      gst_percent: Number(it.gst_percent),
      taxable_amount: Number(it.taxable_amount),
      gst_amount: Number(it.gst_amount),
      line_total: Number(it.line_total),
    }));

    return {
      id: String(r.id),
      credit_note_number: String(r.credit_note_number),
      bill_id: String(r.bill_id),
      invoice_number: String(r.invoice_number),
      reason: String(r.reason),
      taxable_total: Number(r.taxable_total),
      gst_total: Number(r.gst_total),
      grand_total: Number(r.grand_total),
      created_by: String(r.created_by),
      created_by_role: String(r.created_by_role) as UserRole,
      created_at: String(r.created_at),
      items: cnItems,
    };
  });

  return { items, total: count ?? 0 };
}

export async function listAuditLogs(params?: {
  page?: number;
  pageSize?: number;
}): Promise<{ items: AuditLogEntry[]; total: number }> {
  assertReady();
  const page = Math.max(1, params?.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 40));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const supabase = getSupabaseClient();
  const { data, count, error } = await supabase
    .from('audit_logs')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    if (isNetworkFailure(error)) throw new OfflineDatabaseError();
    throw new Error(error.message);
  }

  return {
    items: (data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: String(r.id),
        action: String(r.action),
        entity_type: String(r.entity_type),
        entity_id: String(r.entity_id),
        actor_name: String(r.actor_name),
        actor_role: String(r.actor_role) as UserRole,
        summary: String(r.summary),
        metadata: (r.metadata as Record<string, unknown>) ?? {},
        created_at: String(r.created_at),
      };
    }),
    total: count ?? 0,
  };
}

export function isProductLowStock(product: Product): boolean {
  const threshold = product.low_stock_threshold ?? 5;
  if (product.stock_quantity === null) return false;
  return product.stock_quantity <= threshold;
}

export async function exportAllShopData(): Promise<string> {
  assertReady();
  const supabase = getSupabaseClient();
  const [products, ledger, bills, billItems, creditNotes, cnItems, audit] = await Promise.all([
    supabase.from('products').select('*').order('created_at', { ascending: true }),
    supabase.from('stock_ledger').select('*').order('created_at', { ascending: true }),
    supabase.from('bills').select('*').order('created_at', { ascending: true }),
    supabase.from('bill_items').select('*'),
    supabase.from('credit_notes').select('*').order('created_at', { ascending: true }),
    supabase.from('credit_note_items').select('*'),
    supabase.from('audit_logs').select('*').order('created_at', { ascending: true }),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    version: 1,
    tables: {
      products: products.data ?? [],
      stock_ledger: ledger.data ?? [],
      bills: bills.data ?? [],
      bill_items: billItems.data ?? [],
      credit_notes: creditNotes.data ?? [],
      credit_note_items: cnItems.data ?? [],
      audit_logs: audit.data ?? [],
    },
  };

  return JSON.stringify(payload, null, 2);
}
