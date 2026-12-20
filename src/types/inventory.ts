export type UserRole = 'admin' | 'staff';

export interface ShopUser {
  id: string;
  username: string;
  display_name: string;
  role: UserRole;
  active: boolean;
}

export type StockMovementType =
  | 'sale'
  | 'sale_cancel'
  | 'stock_in'
  | 'adjustment'
  | 'return'
  | 'stock_take';

export interface StockLedgerEntry {
  id: string;
  product_id: string;
  movement_type: StockMovementType;
  quantity_delta: number;
  balance_before: number;
  balance_after: number;
  unit_cost: number | null;
  supplier: string | null;
  reason: string | null;
  reference_type: string | null;
  reference_id: string | null;
  actor_name: string;
  actor_role: UserRole;
  movement_date: string;
  created_at: string;
  product?: {
    name: string;
    barcode: string;
    variant: string | null;
    unit: string | null;
  };
}

export type PaymentMode = 'cash' | 'upi' | 'card' | 'credit';
export type SupplyType = 'intra' | 'inter';
export type BillStatus = 'finalized' | 'cancelled';

export interface BillItemRecord {
  id: string;
  bill_id: string;
  product_id: string;
  barcode: string;
  product_name: string;
  category: string | null;
  variant: string | null;
  hsn_code: string | null;
  unit_price: number;
  cost_price_snapshot: number | null;
  gst_percent: number;
  price_includes_gst: boolean;
  quantity: number;
  returned_quantity: number;
  deducted_quantity: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  gst_amount: number;
  line_total: number;
}

export interface BillRecord {
  id: string;
  invoice_number: string;
  status: BillStatus;
  payment_mode: PaymentMode;
  supply_type: SupplyType;
  customer_name: string | null;
  customer_phone: string | null;
  taxable_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  gst_total: number;
  grand_total: number;
  cancel_reason: string | null;
  cancelled_by: string | null;
  cancelled_at: string | null;
  created_by: string;
  created_by_role: UserRole;
  created_at: string;
  items: BillItemRecord[];
}

export interface CreditNoteItemRecord {
  id: string;
  credit_note_id: string;
  bill_item_id: string;
  product_id: string;
  barcode: string;
  product_name: string;
  quantity: number;
  gst_percent: number;
  taxable_amount: number;
  gst_amount: number;
  line_total: number;
}

export interface CreditNoteRecord {
  id: string;
  credit_note_number: string;
  bill_id: string;
  invoice_number: string;
  reason: string;
  taxable_total: number;
  gst_total: number;
  grand_total: number;
  created_by: string;
  created_by_role: UserRole;
  created_at: string;
  items: CreditNoteItemRecord[];
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  actor_name: string;
  actor_role: UserRole;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}
