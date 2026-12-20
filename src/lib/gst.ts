import type { BillListItem } from '@/types/product';

export interface GstBreakdown {
  /** Unrounded taxable base price for downstream line math */
  rawBasePrice: number;
  /** Unrounded GST tax amount for downstream line math */
  rawGstAmount: number;
  /** Unrounded final price including GST */
  rawTotalPrice: number;
  /** Taxable base price rounded to 2 decimal places */
  basePrice: number;
  /** Total GST amount rounded to 2 decimal places */
  gstAmount: number;
  /** Final GST-inclusive selling price rounded to 2 decimal places */
  totalPrice: number;
  /** Half of total GST for intra-state CGST display */
  cgstAmount: number;
  /** Half of total GST for intra-state SGST display */
  sgstAmount: number;
  gstPercent: number;
  priceIncludesGst: boolean;
}

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Computes GST breakdown from an entered price and GST %.
 * Keeps full floating-point precision internally and rounds only final outputs.
 */
export function calculateGstBreakdown(
  price: number,
  gstPercent: number,
  priceIncludesGst: boolean,
): GstBreakdown {
  const safePrice = Number.isFinite(price) && price > 0 ? price : 0;
  const safeGst = Number.isFinite(gstPercent) && gstPercent >= 0 ? gstPercent : 0;

  let rawBasePrice: number;
  let rawGstAmount: number;
  let rawTotalPrice: number;

  if (priceIncludesGst) {
    rawBasePrice = safeGst === 0 ? safePrice : safePrice / (1 + safeGst / 100);
    rawGstAmount = safePrice - rawBasePrice;
    rawTotalPrice = safePrice;
  } else {
    rawBasePrice = safePrice;
    rawGstAmount = (safePrice * safeGst) / 100;
    rawTotalPrice = safePrice + rawGstAmount;
  }

  const totalPrice = roundCurrency(rawTotalPrice);
  const basePrice = roundCurrency(rawBasePrice);
  const gstAmount = roundCurrency(totalPrice - basePrice);
  const cgstAmount = roundCurrency(gstAmount / 2);
  const sgstAmount = roundCurrency(gstAmount - cgstAmount);

  return {
    rawBasePrice,
    rawGstAmount,
    rawTotalPrice,
    basePrice,
    gstAmount,
    totalPrice,
    cgstAmount,
    sgstAmount,
    gstPercent: safeGst,
    priceIncludesGst,
  };
}

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatInr(amount: number): string {
  return INR_FORMATTER.format(roundCurrency(amount));
}

export interface BillListSummary {
  itemCount: number;
  taxableTotal: number;
  gstTotal: number;
  grandTotal: number;
}

export function calculateBillSummary(items: BillListItem[]): BillListSummary {
  let itemCount = 0;
  let rawTaxable = 0;
  let rawTotal = 0;

  for (const item of items) {
    const qty = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0;
    if (qty <= 0) continue;
    itemCount += qty;
    const unit = calculateGstBreakdown(
      item.product.price,
      item.product.gst_percent,
      item.product.price_includes_gst,
    );
    rawTaxable += unit.rawBasePrice * qty;
    rawTotal += unit.rawTotalPrice * qty;
  }

  const grandTotal = roundCurrency(rawTotal);
  const taxableTotal = roundCurrency(rawTaxable);
  const gstTotal = roundCurrency(grandTotal - taxableTotal);

  return {
    itemCount,
    taxableTotal,
    gstTotal,
    grandTotal,
  };
}
