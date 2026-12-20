import { describe, expect, it } from 'vitest';
import {
  buildDeadStockReport,
  buildGstReport,
  buildProfitReport,
  buildStockValuationReport,
  computeCategorySales,
  computeDashboardKpis,
  computePaymentModeSales,
  computeSalesTrend,
  computeTopProducts,
  getBillNetGrandTotal,
} from '@/lib/reportsEngine';
import type { BillRecord, CreditNoteRecord } from '@/types/inventory';
import type { Product } from '@/types/product';

const sampleProducts: Product[] = [
  {
    id: 'p1',
    barcode: '2000000000017',
    name: 'Cotton T-Shirt',
    price: 525,
    gst_percent: 5,
    price_includes_gst: true,
    category: 'Clothes',
    brand: 'Basics',
    variant: 'L / Black',
    sku: null,
    hsn_code: '6109',
    cost_price: 300,
    stock_quantity: 4,
    unit: 'pcs',
    description: null,
    image_url: null,
    low_stock_threshold: 5,
    parent_product_id: null,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-20T00:00:00.000Z',
  },
  {
    id: 'p2',
    barcode: '2000000000024',
    name: 'Mystery Gift Box',
    price: 1180,
    gst_percent: 18,
    price_includes_gst: true,
    category: 'Other',
    brand: null,
    variant: null,
    sku: null,
    hsn_code: null,
    cost_price: null,
    stock_quantity: 10,
    unit: 'pcs',
    description: null,
    image_url: null,
    low_stock_threshold: 5,
    parent_product_id: null,
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
  },
];

const sampleBills: BillRecord[] = [
  {
    id: 'b1',
    invoice_number: 'INV-20261220-001',
    status: 'finalized',
    payment_mode: 'upi',
    supply_type: 'intra',
    customer_name: 'Riya',
    customer_phone: null,
    taxable_total: 1500,
    cgst_total: 102.5,
    sgst_total: 102.5,
    igst_total: 0,
    gst_total: 205,
    grand_total: 1705,
    cancel_reason: null,
    cancelled_by: null,
    cancelled_at: null,
    created_by: 'Owner',
    created_by_role: 'admin',
    created_at: '2026-12-20T10:00:00.000Z',
    items: [
      {
        id: 'bi1',
        bill_id: 'b1',
        product_id: 'p1',
        barcode: '2000000000017',
        product_name: 'Cotton T-Shirt',
        category: 'Clothes',
        variant: 'L / Black',
        hsn_code: '6109',
        unit_price: 525,
        cost_price_snapshot: 300,
        gst_percent: 5,
        price_includes_gst: true,
        quantity: 1,
        returned_quantity: 0,
        deducted_quantity: 1,
        taxable_amount: 500,
        cgst_amount: 12.5,
        sgst_amount: 12.5,
        igst_amount: 0,
        gst_amount: 25,
        line_total: 525,
      },
      {
        id: 'bi2',
        bill_id: 'b1',
        product_id: 'p2',
        barcode: '2000000000024',
        product_name: 'Mystery Gift Box',
        category: 'Other',
        variant: null,
        hsn_code: null,
        unit_price: 1180,
        cost_price_snapshot: null,
        gst_percent: 18,
        price_includes_gst: true,
        quantity: 1,
        returned_quantity: 0,
        deducted_quantity: 1,
        taxable_amount: 1000,
        cgst_amount: 90,
        sgst_amount: 90,
        igst_amount: 0,
        gst_amount: 180,
        line_total: 1180,
      },
    ],
  },
  {
    id: 'b2',
    invoice_number: 'INV-20261220-002',
    status: 'cancelled',
    payment_mode: 'cash',
    supply_type: 'intra',
    customer_name: null,
    customer_phone: null,
    taxable_total: 500,
    cgst_total: 12.5,
    sgst_total: 12.5,
    igst_total: 0,
    gst_total: 25,
    grand_total: 525,
    cancel_reason: 'Customer changed mind',
    cancelled_by: 'Owner',
    cancelled_at: '2026-12-20T11:00:00.000Z',
    created_by: 'Owner',
    created_by_role: 'admin',
    created_at: '2026-12-20T10:30:00.000Z',
    items: [],
  },
];

describe('reportsEngine calculations', () => {
  it('computes KPIs excluding cancelled bills and subtracting credit notes', () => {
    const creditNotes: CreditNoteRecord[] = [];
    const kpis = computeDashboardKpis(
      sampleBills,
      creditNotes,
      sampleProducts,
      new Date('2026-12-20T15:00:00.000Z'),
    );
    expect(kpis.todaysSales).toBe(1705);
    expect(kpis.thisMonthSales).toBe(1705);
    expect(kpis.billsCount).toBe(1);
    expect(kpis.averageBillValue).toBe(1705);
    expect(kpis.totalGstCollected).toBe(205);
    expect(kpis.lowStockCount).toBe(1); // p1 stock 4 <= threshold 5
  });

  it('groups GST report accurately by slab and handles CGST/SGST', () => {
    const gst = buildGstReport(sampleBills);
    expect(gst.rows).toHaveLength(2);
    expect(gst.rows[0]).toMatchObject({
      gstPercent: 5,
      taxableAmount: 500,
      cgstAmount: 12.5,
      sgstAmount: 12.5,
      totalGst: 25,
    });
    expect(gst.totals.totalGst).toBe(205);
    expect(gst.totals.grossTotal).toBe(1705);
  });

  it('marks missing cost_price as null (N/A) in stock valuation and profit reports without guessing', () => {
    const val = buildStockValuationReport(sampleProducts);
    expect(val.totalKnownValue).toBe(1200); // 4 * 300
    expect(val.missingCostCount).toBe(1);
    expect(val.rows.find((r) => r.id === 'p2')?.valuation).toBeNull();

    const profit = buildProfitReport(sampleBills);
    expect(profit.totalKnownProfit).toBe(200); // 500 rev - 300 cost
    expect(profit.missingCostLines).toBe(1);
    expect(profit.rows.find((r) => r.productName === 'Mystery Gift Box')?.profit).toBeNull();
  });

  it('computes top products, category breakdown, payment modes, dead stock, and empty states', () => {
    expect(computeTopProducts(sampleBills, 10)).toHaveLength(2);
    expect(computeCategorySales(sampleBills)).toHaveLength(2);
    expect(computePaymentModeSales(sampleBills).find((p) => p.label === 'UPI')?.amount).toBe(1705);

    const dead = buildDeadStockReport(
      [...sampleProducts, { ...sampleProducts[0]!, id: 'p3', name: 'Old Jacket', stock_quantity: 3 }],
      sampleBills,
      30,
      new Date('2026-12-20T15:00:00.000Z'),
    );
    expect(dead.some((d) => d.id === 'p3')).toBe(true);

    const emptyKpis = computeDashboardKpis([], [], []);
    expect(emptyKpis).toEqual({
      todaysSales: 0,
      thisMonthSales: 0,
      billsCount: 0,
      averageBillValue: 0,
      totalGstCollected: 0,
      lowStockCount: 0,
    });
  });

  it('reconciles trend and payment mode charts net of returned quantities', () => {
    const partialReturnBill: BillRecord = {
      ...sampleBills[0]!,
      items: [
        sampleBills[0]!.items[0]!,
        { ...sampleBills[0]!.items[1]!, returned_quantity: 1 },
      ],
    };
    expect(getBillNetGrandTotal(partialReturnBill)).toBe(525);
    expect(computeSalesTrend([partialReturnBill], 'daily')[0]?.sales).toBe(525);
    expect(
      computePaymentModeSales([partialReturnBill]).find((p) => p.label === 'UPI')?.amount,
    ).toBe(525);
  });
});
