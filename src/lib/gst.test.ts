import { describe, expect, it } from 'vitest';
import { calculateBillSummary, calculateGstBreakdown, formatInr } from '@/lib/gst';
import type { Product } from '@/types/product';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p-1',
    barcode: '8901234567890',
    name: 'Test Item',
    price: 118,
    gst_percent: 18,
    price_includes_gst: true,
    category: null,
    brand: null,
    variant: null,
    sku: null,
    hsn_code: null,
    cost_price: null,
    stock_quantity: null,
    unit: null,
    description: null,
    image_url: null,
    created_at: '2026-12-20T00:00:00.000Z',
    updated_at: '2026-12-20T00:00:00.000Z',
    ...overrides,
  };
}

describe('GST calculations and INR formatting', () => {
  it('computes GST-inclusive breakdown accurately', () => {
    const res = calculateGstBreakdown(118, 18, true);
    expect(res.basePrice).toBe(100);
    expect(res.gstAmount).toBe(18);
    expect(res.totalPrice).toBe(118);
    expect(res.cgstAmount).toBe(9);
    expect(res.sgstAmount).toBe(9);
  });

  it('computes GST-exclusive breakdown accurately', () => {
    const res = calculateGstBreakdown(100, 18, false);
    expect(res.basePrice).toBe(100);
    expect(res.gstAmount).toBe(18);
    expect(res.totalPrice).toBe(118);
  });

  it('handles 0% GST and fractional custom GST rates without intermediate rounding drift', () => {
    const zero = calculateGstBreakdown(250, 0, true);
    expect(zero.basePrice).toBe(250);
    expect(zero.gstAmount).toBe(0);
    expect(zero.totalPrice).toBe(250);

    // 3 units of 100 incl. 12% GST: rawBase = 89.2857... -> 3 * 89.2857 = 267.86, total = 300.00
    const summary = calculateBillSummary([
      { product: makeProduct({ price: 100, gst_percent: 12, price_includes_gst: true }), quantity: 3 },
    ]);
    expect(summary.itemCount).toBe(3);
    expect(summary.grandTotal).toBe(300);
    expect(summary.taxableTotal).toBe(267.86);
    expect(summary.gstTotal).toBe(32.14);
  });

  it('formats INR using Indian numbering system', () => {
    expect(formatInr(123456.78)).toBe('₹1,23,456.78');
  });
});
