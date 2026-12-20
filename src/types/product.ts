export const GST_SLABS = [0, 3, 5, 12, 18, 28] as const;

export const PRODUCT_CATEGORIES = [
  'Clothes',
  'Footwear',
  'Electronics',
  'Grocery',
  'Other',
] as const;

export const PRODUCT_UNITS = ['pcs', 'kg', 'litre', 'pair'] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export interface Product {
  id: string;
  barcode: string;
  name: string;
  price: number;
  gst_percent: number;
  price_includes_gst: boolean;
  category: string | null;
  brand: string | null;
  variant: string | null;
  sku: string | null;
  hsn_code: string | null;
  cost_price: number | null;
  stock_quantity: number | null;
  unit: ProductUnit | null;
  description: string | null;
  image_url: string | null;
  low_stock_threshold?: number;
  parent_product_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductWritePayload {
  barcode: string;
  name: string;
  price: number;
  gst_percent: number;
  price_includes_gst: boolean;
  category: string | null;
  brand: string | null;
  variant: string | null;
  sku: string | null;
  hsn_code: string | null;
  cost_price: number | null;
  stock_quantity: number | null;
  unit: ProductUnit | null;
  description: string | null;
  image_url: string | null;
  low_stock_threshold?: number;
  parent_product_id?: string | null;
}

export interface ProductFormDraft {
  barcode: string;
  name: string;
  price: string;
  gstPreset: string; // '0' | '3' | '5' | '12' | '18' | '28' | 'custom'
  customGst: string;
  priceIncludesGst: boolean;
  categorySelect: string; // '' | 'Clothes' | ... | 'custom'
  customCategory: string;
  brand: string;
  variant: string;
  sku: string;
  hsnCode: string;
  costPrice: string;
  stockQuantity: string;
  unit: '' | ProductUnit;
  description: string;
  imageUrl: string;
  lowStockThreshold?: string;
  parentProductId?: string;
}

export interface ProductFormErrors {
  barcode?: string;
  name?: string;
  price?: string;
  gstPercent?: string;
}

export interface ExternalProductSuggestion {
  source: 'openfoodfacts';
  name?: string;
  brand?: string;
  category?: string;
  imageUrl?: string;
}

export interface BillListItem {
  product: Product;
  quantity: number;
}
