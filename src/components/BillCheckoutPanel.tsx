import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Minus,
  Plus,
  Printer,
  Receipt,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { calculateBillSummary, formatInr } from '@/lib/gst';
import { finalizeBill, getBillByInvoiceNumber } from '@/lib/inventoryApi';
import { exportInvoicePdf, printThermalInvoice } from '@/lib/reportExports';
import type { BillRecord, PaymentMode, SupplyType, UserRole } from '@/types/inventory';
import type { BillListItem } from '@/types/product';

interface BillCheckoutPanelProps {
  billItems: BillListItem[];
  actorName: string;
  actorRole: UserRole;
  onUpdateQty: (productId: string, delta: number) => void;
  onClearBill: () => void;
  onBillFinalized: (invoiceNumber: string) => void;
}

const PAYMENT_MODES: Array<{ id: PaymentMode; label: string }> = [
  { id: 'cash', label: 'Cash' },
  { id: 'upi', label: 'UPI' },
  { id: 'card', label: 'Card' },
  { id: 'credit', label: 'Credit' },
];

export function BillCheckoutPanel({
  billItems,
  actorName,
  actorRole,
  onUpdateQty,
  onClearBill,
  onBillFinalized,
}: BillCheckoutPanelProps) {
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [supplyType, setSupplyType] = useState<SupplyType>('intra');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [allowOversell, setAllowOversell] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastInvoice, setLastInvoice] = useState<BillRecord | null>(null);

  const summary = useMemo(() => calculateBillSummary(billItems), [billItems]);

  const oversellItems = useMemo(
    () =>
      billItems.filter((item) => {
        const available = item.product.stock_quantity ?? 0;
        return item.quantity > available;
      }),
    [billItems],
  );

  const hasOversell = oversellItems.length > 0;
  const blockedForRole = hasOversell && (actorRole !== 'admin' || !allowOversell);

  const handleFinalize = async () => {
    if (billItems.length === 0 || blockedForRole) return;
    setFinalizing(true);
    setErrorMsg(null);
    try {
      const res = await finalizeBill({
        items: billItems.map((b) => ({
          product_id: b.product.id,
          quantity: b.quantity,
        })),
        paymentMode,
        supplyType,
        customerName,
        customerPhone,
        allowOversell: actorRole === 'admin' && allowOversell,
        actor: { name: actorName, role: actorRole },
      });
      const fullBill = await getBillByInvoiceNumber(res.invoice_number).catch(() => null);
      setLastInvoice(fullBill);
      setCustomerName('');
      setCustomerPhone('');
      setAllowOversell(false);
      onClearBill();
      onBillFinalized(res.invoice_number);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to finalize bill.');
    } finally {
      setFinalizing(false);
    }
  };

  if (billItems.length === 0 && !lastInvoice) {
    return null;
  }

  return (
    <div className="space-y-3">
      {lastInvoice ? (
        <div className="card space-y-3" role="status">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={18} className="text-success" aria-hidden="true" />
              <div>
                <h4 className="section-title text-sm">
                  Invoice Finalized: {lastInvoice.invoice_number}
                </h4>
                <p className="muted-text text-xs">
                  {formatInr(lastInvoice.grand_total)} · {lastInvoice.payment_mode.toUpperCase()}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn btn-primary btn-sm touch-btn"
                onClick={() => exportInvoicePdf(lastInvoice)}
              >
                <FileText size={14} aria-hidden="true" />
                <span>Invoice PDF</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm touch-btn"
                onClick={() => printThermalInvoice(lastInvoice, 80)}
              >
                <Printer size={14} aria-hidden="true" />
                <span>Print 80mm</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm touch-btn"
                onClick={() => setLastInvoice(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {billItems.length > 0 ? (
        <div className="card space-y-3" aria-label="Current bill list">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShoppingBag size={16} aria-hidden="true" />
              <h3 className="section-title text-sm">
                Bill / POS Checkout ({summary.itemCount} items)
              </h3>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onClearBill}
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>

          <ul className="space-y-2 max-h-56 overflow-y-auto">
            {billItems.map(({ product, quantity }) => {
              const available = product.stock_quantity ?? 0;
              const isOver = quantity > available;
              return (
                <li key={product.id} className="bill-list-row">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-sm">
                      {product.variant
                        ? `${product.name} (${product.variant})`
                        : product.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="muted-text font-mono">{product.barcode}</span>
                      <span className={isOver ? 'badge badge-error' : 'badge'}>
                        Stock: {available} {product.unit ?? 'pcs'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Decrease quantity of ${product.name}`}
                      onClick={() => onUpdateQty(product.id, -1)}
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-7 text-center font-semibold text-sm">{quantity}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Increase quantity of ${product.name}`}
                      onClick={() => onUpdateQty(product.id, 1)}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {hasOversell ? (
            <div role="alert" className="alert alert-error space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle size={15} aria-hidden="true" />
                <span>
                  Insufficient stock for{' '}
                  {oversellItems
                    .map(
                      (i) =>
                        `${i.product.name} (avail ${i.product.stock_quantity ?? 0}, need ${i.quantity})`,
                    )
                    .join(', ')}
                </span>
              </div>
              {actorRole === 'admin' ? (
                <label className="checkbox-row text-xs">
                  <input
                    type="checkbox"
                    className="toggle-checkbox"
                    checked={allowOversell}
                    onChange={(e) => setAllowOversell(e.target.checked)}
                  />
                  <span>Admin override: allow finalizing bill above available stock</span>
                </label>
              ) : (
                <p className="m-0 text-xs">
                  Reduce quantity or ask an Admin to override stock limits.
                </p>
              )}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="field-group">
              <span className="text-xs">Payment mode</span>
              <select
                className="input"
                aria-label="Payment mode"
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-group">
              <span className="text-xs">GST supply type</span>
              <select
                className="input"
                aria-label="GST supply type"
                value={supplyType}
                onChange={(e) => setSupplyType(e.target.value as SupplyType)}
              >
                <option value="intra">Intra-state (CGST + SGST)</option>
                <option value="inter">Inter-state (IGST)</option>
              </select>
            </label>

            <input
              type="text"
              className="input"
              placeholder="Customer name (optional)"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
            <input
              type="tel"
              className="input"
              placeholder="Customer phone (optional)"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
            />
          </div>

          <div className="gst-mini-grid">
            <div>
              <span className="muted-text text-xs">Taxable</span>
              <div className="font-semibold text-sm">{formatInr(summary.taxableTotal)}</div>
            </div>
            <div>
              <span className="muted-text text-xs">GST</span>
              <div className="font-semibold text-sm">{formatInr(summary.gstTotal)}</div>
            </div>
            <div>
              <span className="muted-text text-xs">Grand Total</span>
              <div className="font-semibold text-sm">{formatInr(summary.grandTotal)}</div>
            </div>
          </div>

          {errorMsg ? (
            <div role="alert" className="alert alert-error">
              {errorMsg}
            </div>
          ) : null}

          <button
            type="button"
            className="btn btn-primary touch-btn w-full"
            disabled={finalizing || blockedForRole}
            onClick={() => void handleFinalize()}
          >
            <Receipt size={16} aria-hidden="true" />
            <span>
              {finalizing
                ? 'Finalizing bill…'
                : `Finalize Bill (${formatInr(summary.grandTotal)})`}
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
