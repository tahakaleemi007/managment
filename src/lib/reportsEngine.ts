import { roundCurrency } from '@/lib/gst';
import { isProductLowStock } from '@/lib/inventoryApi';
import type { BillRecord, CreditNoteRecord, PaymentMode } from '@/types/inventory';
import type { Product } from '@/types/product';

export interface DashboardKpis {
  todaysSales: number;
  thisMonthSales: number;
  billsCount: number;
  averageBillValue: number;
  totalGstCollected: number;
  lowStockCount: number;
}

export interface TrendBucket {
  label: string;
  sales: number;
  bills: number;
}

export interface TopProductRow {
  productId: string;
  name: string;
  barcode: string;
  quantitySold: number;
  revenue: number;
}

export interface GroupSalesRow {
  label: string;
  amount: number;
  count: number;
}

export interface GstRateSummaryRow {
  gstPercent: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalGst: number;
  grossTotal: number;
}

export interface StockValuationRow {
  id: string;
  barcode: string;
  name: string;
  category: string;
  stockQuantity: number;
  costPrice: number | null;
  valuation: number | null;
}

export interface ProfitReportRow {
  invoiceNumber: string;
  date: string;
  productName: string;
  quantity: number;
  netRevenue: number;
  costPrice: number | null;
  totalCost: number | null;
  profit: number | null;
}

export interface DeadStockRow {
  id: string;
  barcode: string;
  name: string;
  category: string;
  stockQuantity: number;
  costValue: number | null;
  lastSoldAt: string | null;
}

function isSameLocalDay(dateIso: string, ref: Date): boolean {
  const d = new Date(dateIso);
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

function isSameLocalMonth(dateIso: string, ref: Date): boolean {
  const d = new Date(dateIso);
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();
}

export function filterBillsByDateRange(
  bills: BillRecord[],
  fromDate?: string,
  toDate?: string,
): BillRecord[] {
  return bills.filter((b) => {
    const day = b.created_at.slice(0, 10);
    if (fromDate && day < fromDate) return false;
    if (toDate && day > toDate) return false;
    return true;
  });
}

export function filterCreditNotesByDateRange(
  notes: CreditNoteRecord[],
  fromDate?: string,
  toDate?: string,
): CreditNoteRecord[] {
  return notes.filter((n) => {
    const day = n.created_at.slice(0, 10);
    if (fromDate && day < fromDate) return false;
    if (toDate && day > toDate) return false;
    return true;
  });
}

export function computeDashboardKpis(
  bills: BillRecord[],
  creditNotes: CreditNoteRecord[],
  products: Product[],
  now = new Date(),
): DashboardKpis {
  const finalized = bills.filter((b) => b.status === 'finalized');
  let rawToday = 0;
  let rawMonth = 0;
  let rawTotal = 0;
  let rawGst = 0;

  for (const bill of finalized) {
    rawTotal += bill.grand_total;
    rawGst += bill.gst_total;
    if (isSameLocalDay(bill.created_at, now)) {
      rawToday += bill.grand_total;
    }
    if (isSameLocalMonth(bill.created_at, now)) {
      rawMonth += bill.grand_total;
    }
  }

  for (const cn of creditNotes) {
    rawTotal -= cn.grand_total;
    rawGst -= cn.gst_total;
    if (isSameLocalDay(cn.created_at, now)) {
      rawToday -= cn.grand_total;
    }
    if (isSameLocalMonth(cn.created_at, now)) {
      rawMonth -= cn.grand_total;
    }
  }

  const billsCount = finalized.length;
  const averageBillValue = billsCount > 0 ? roundCurrency(Math.max(0, rawTotal) / billsCount) : 0;
  const lowStockCount = products.filter(isProductLowStock).length;

  return {
    todaysSales: roundCurrency(Math.max(0, rawToday)),
    thisMonthSales: roundCurrency(Math.max(0, rawMonth)),
    billsCount,
    averageBillValue,
    totalGstCollected: roundCurrency(Math.max(0, rawGst)),
    lowStockCount,
  };
}

export function getBillNetGrandTotal(bill: BillRecord): number {
  if (bill.status === 'cancelled') return 0;
  if (!bill.items || bill.items.length === 0) return bill.grand_total;
  let raw = 0;
  for (const item of bill.items) {
    const netQty = Math.max(0, item.quantity - item.returned_quantity);
    if (netQty <= 0) continue;
    raw += (item.line_total / item.quantity) * netQty;
  }
  return roundCurrency(raw);
}

export function computeSalesTrend(
  bills: BillRecord[],
  granularity: 'daily' | 'weekly' | 'monthly',
): TrendBucket[] {
  const finalized = bills.filter((b) => b.status === 'finalized');
  const map = new Map<string, { sales: number; bills: number }>();

  for (const bill of finalized) {
    const d = new Date(bill.created_at);
    let key: string;
    if (granularity === 'monthly') {
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    } else if (granularity === 'weekly') {
      const start = new Date(d);
      const day = start.getDay();
      start.setDate(start.getDate() - day);
      key = start.toISOString().slice(0, 10);
    } else {
      key = d.toISOString().slice(0, 10);
    }
    const cur = map.get(key) ?? { sales: 0, bills: 0 };
    cur.sales += getBillNetGrandTotal(bill);
    cur.bills += 1;
    map.set(key, cur);
  }

  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([label, val]) => ({
      label,
      sales: roundCurrency(val.sales),
      bills: val.bills,
    }));
}

export function computeTopProducts(bills: BillRecord[], limit = 10): TopProductRow[] {
  const finalized = bills.filter((b) => b.status === 'finalized');
  const map = new Map<string, TopProductRow>();

  for (const bill of finalized) {
    for (const item of bill.items) {
      const netQty = Math.max(0, item.quantity - item.returned_quantity);
      if (netQty <= 0) continue;
      const netRev = (item.line_total / item.quantity) * netQty;
      const existing = map.get(item.product_id) ?? {
        productId: item.product_id,
        name: item.variant ? `${item.product_name} (${item.variant})` : item.product_name,
        barcode: item.barcode,
        quantitySold: 0,
        revenue: 0,
      };
      existing.quantitySold += netQty;
      existing.revenue += netRev;
      map.set(item.product_id, existing);
    }
  }

  return [...map.values()]
    .map((r) => ({
      ...r,
      quantitySold: roundCurrency(r.quantitySold),
      revenue: roundCurrency(r.revenue),
    }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}

export function computeCategorySales(bills: BillRecord[]): GroupSalesRow[] {
  const finalized = bills.filter((b) => b.status === 'finalized');
  const map = new Map<string, { amount: number; count: number }>();

  for (const bill of finalized) {
    for (const item of bill.items) {
      const netQty = Math.max(0, item.quantity - item.returned_quantity);
      if (netQty <= 0) continue;
      const cat = item.category?.trim() || 'Uncategorized';
      const cur = map.get(cat) ?? { amount: 0, count: 0 };
      cur.amount += (item.line_total / item.quantity) * netQty;
      cur.count += netQty;
      map.set(cat, cur);
    }
  }

  return [...map.entries()]
    .map(([label, v]) => ({
      label,
      amount: roundCurrency(v.amount),
      count: roundCurrency(v.count),
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function computePaymentModeSales(bills: BillRecord[]): GroupSalesRow[] {
  const finalized = bills.filter((b) => b.status === 'finalized');
  const modes: PaymentMode[] = ['cash', 'upi', 'card', 'credit'];
  const map = new Map<PaymentMode, { amount: number; count: number }>();
  modes.forEach((m) => map.set(m, { amount: 0, count: 0 }));

  for (const bill of finalized) {
    const cur = map.get(bill.payment_mode) ?? { amount: 0, count: 0 };
    cur.amount += getBillNetGrandTotal(bill);
    cur.count += 1;
    map.set(bill.payment_mode, cur);
  }

  return modes.map((m) => {
    const v = map.get(m)!;
    return {
      label: m.toUpperCase(),
      amount: roundCurrency(v.amount),
      count: v.count,
    };
  });
}

export function buildGstReport(bills: BillRecord[]): {
  rows: GstRateSummaryRow[];
  totals: Omit<GstRateSummaryRow, 'gstPercent'>;
} {
  const finalized = bills.filter((b) => b.status === 'finalized');
  const byRate = new Map<
    number,
    { taxable: number; cgst: number; sgst: number; igst: number; gst: number; gross: number }
  >();

  for (const bill of finalized) {
    for (const item of bill.items) {
      const netQty = Math.max(0, item.quantity - item.returned_quantity);
      if (netQty <= 0) continue;
      const factor = netQty / item.quantity;
      const rate = item.gst_percent;
      const cur = byRate.get(rate) ?? {
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        gst: 0,
        gross: 0,
      };
      cur.taxable += item.taxable_amount * factor;
      cur.cgst += item.cgst_amount * factor;
      cur.sgst += item.sgst_amount * factor;
      cur.igst += item.igst_amount * factor;
      cur.gst += item.gst_amount * factor;
      cur.gross += item.line_total * factor;
      byRate.set(rate, cur);
    }
  }

  const rows: GstRateSummaryRow[] = [...byRate.entries()]
    .sort(([a], [b]) => a - b)
    .map(([gstPercent, v]) => ({
      gstPercent,
      taxableAmount: roundCurrency(v.taxable),
      cgstAmount: roundCurrency(v.cgst),
      sgstAmount: roundCurrency(v.sgst),
      igstAmount: roundCurrency(v.igst),
      totalGst: roundCurrency(v.gst),
      grossTotal: roundCurrency(v.gross),
    }));

  const totals = rows.reduce(
    (acc, r) => ({
      taxableAmount: roundCurrency(acc.taxableAmount + r.taxableAmount),
      cgstAmount: roundCurrency(acc.cgstAmount + r.cgstAmount),
      sgstAmount: roundCurrency(acc.sgstAmount + r.sgstAmount),
      igstAmount: roundCurrency(acc.igstAmount + r.igstAmount),
      totalGst: roundCurrency(acc.totalGst + r.totalGst),
      grossTotal: roundCurrency(acc.grossTotal + r.grossTotal),
    }),
    {
      taxableAmount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      totalGst: 0,
      grossTotal: 0,
    },
  );

  return { rows, totals };
}

export function buildStockValuationReport(products: Product[]): {
  rows: StockValuationRow[];
  totalKnownValue: number;
  missingCostCount: number;
} {
  let totalKnownValue = 0;
  let missingCostCount = 0;

  const rows: StockValuationRow[] = products.map((p) => {
    const qty = p.stock_quantity ?? 0;
    const cost = p.cost_price;
    const valuation = cost !== null ? roundCurrency(qty * cost) : null;
    if (valuation !== null) {
      totalKnownValue = roundCurrency(totalKnownValue + valuation);
    } else if (qty > 0) {
      missingCostCount += 1;
    }
    return {
      id: p.id,
      barcode: p.barcode,
      name: p.variant ? `${p.name} (${p.variant})` : p.name,
      category: p.category ?? 'Uncategorized',
      stockQuantity: qty,
      costPrice: cost,
      valuation,
    };
  });

  return { rows, totalKnownValue, missingCostCount };
}

export function buildProfitReport(bills: BillRecord[]): {
  rows: ProfitReportRow[];
  totalKnownProfit: number;
  totalRevenueWithKnownCost: number;
  missingCostLines: number;
} {
  const finalized = bills.filter((b) => b.status === 'finalized');
  const rows: ProfitReportRow[] = [];
  let totalKnownProfit = 0;
  let totalRevenueWithKnownCost = 0;
  let missingCostLines = 0;

  for (const bill of finalized) {
    for (const item of bill.items) {
      const netQty = Math.max(0, item.quantity - item.returned_quantity);
      if (netQty <= 0) continue;
      const netRevenue = roundCurrency((item.taxable_amount / item.quantity) * netQty);
      const cost = item.cost_price_snapshot;
      if (cost === null) {
        missingCostLines += 1;
        rows.push({
          invoiceNumber: bill.invoice_number,
          date: bill.created_at,
          productName: item.variant ? `${item.product_name} (${item.variant})` : item.product_name,
          quantity: netQty,
          netRevenue,
          costPrice: null,
          totalCost: null,
          profit: null,
        });
      } else {
        const totalCost = roundCurrency(cost * netQty);
        const profit = roundCurrency(netRevenue - totalCost);
        totalKnownProfit = roundCurrency(totalKnownProfit + profit);
        totalRevenueWithKnownCost = roundCurrency(totalRevenueWithKnownCost + netRevenue);
        rows.push({
          invoiceNumber: bill.invoice_number,
          date: bill.created_at,
          productName: item.variant ? `${item.product_name} (${item.variant})` : item.product_name,
          quantity: netQty,
          netRevenue,
          costPrice: cost,
          totalCost,
          profit,
        });
      }
    }
  }

  return { rows, totalKnownProfit, totalRevenueWithKnownCost, missingCostLines };
}

export function buildDeadStockReport(
  products: Product[],
  bills: BillRecord[],
  noSalesDays: number,
  now = new Date(),
): DeadStockRow[] {
  const days = Math.max(1, Math.floor(noSalesDays));
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const lastSaleMap = new Map<string, string>();

  for (const bill of bills) {
    if (bill.status !== 'finalized') continue;
    for (const item of bill.items) {
      const prev = lastSaleMap.get(item.product_id);
      if (!prev || bill.created_at > prev) {
        lastSaleMap.set(item.product_id, bill.created_at);
      }
    }
  }

  return products
    .filter((p) => (p.stock_quantity ?? 0) > 0)
    .filter((p) => {
      const lastSold = lastSaleMap.get(p.id);
      if (!lastSold) return true;
      return new Date(lastSold) < cutoff;
    })
    .map((p) => {
      const qty = p.stock_quantity ?? 0;
      return {
        id: p.id,
        barcode: p.barcode,
        name: p.variant ? `${p.name} (${p.variant})` : p.name,
        category: p.category ?? 'Uncategorized',
        stockQuantity: qty,
        costValue: p.cost_price !== null ? roundCurrency(qty * p.cost_price) : null,
        lastSoldAt: lastSaleMap.get(p.id) ?? null,
      };
    });
}
