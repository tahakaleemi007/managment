import {
  AlertTriangle,
  ArrowDownUp,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  PackagePlus,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarcodeScanModal } from '@/components/BarcodeScanModal';
import { playScanBeep, triggerScanVibration } from '@/lib/feedback';
import { formatInr } from '@/lib/gst';
import {
  cancelBill,
  isProductLowStock,
  listBills,
  listCreditNotes,
  listStockLedger,
  processBillReturn,
  recordStockMovement,
} from '@/lib/inventoryApi';
import { createProduct, getProductByBarcode, listProducts } from '@/lib/productsApi';
import {
  exportCreditNotePdf,
  exportInvoicePdf,
  exportTabularCsv,
  exportTabularExcel,
  printThermalInvoice,
} from '@/lib/reportExports';
import { generateUniqueStoreEan13 } from '@/lib/barcodeFieldHelpers';
import type {
  BillRecord,
  CreditNoteRecord,
  StockLedgerEntry,
  StockMovementType,
  UserRole,
} from '@/types/inventory';
import type { Product } from '@/types/product';

type InventorySubTab =
  | 'stock-in'
  | 'adjustments'
  | 'stock-take'
  | 'variants'
  | 'low-stock'
  | 'bills-returns'
  | 'ledger';

interface InventoryViewProps {
  userRole: UserRole;
  actorName: string;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  onInventoryChanged: () => void;
}

export function InventoryView({
  userRole,
  actorName,
  soundEnabled,
  vibrationEnabled,
  onInventoryChanged,
}: InventoryViewProps) {
  const isAdmin = userRole === 'admin';
  const [subTab, setSubTab] = useState<InventorySubTab>('stock-in');

  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Stock In state
  const [stockInBarcode, setStockInBarcode] = useState('');
  const [stockInProduct, setStockInProduct] = useState<Product | null>(null);
  const [stockInQty, setStockInQty] = useState('1');
  const [stockInSupplier, setStockInSupplier] = useState('');
  const [stockInCost, setStockInCost] = useState('');
  const [stockInDate, setStockInDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [repeatPlusOne, setRepeatPlusOne] = useState(false);
  const [scanModalTarget, setScanModalTarget] = useState<
    null | 'stock-in' | 'adjustment' | 'stock-take' | 'return-item'
  >(null);
  const [submitting, setSubmitting] = useState(false);

  // Adjustment state (Admin only)
  const [adjProductId, setAdjProductId] = useState('');
  const [adjDelta, setAdjDelta] = useState('');
  const [adjTypeLabel, setAdjTypeLabel] = useState('Damage');
  const [adjReason, setAdjReason] = useState('');

  // Stock-take state (Admin only)
  const [stockTakeCounts, setStockTakeCounts] = useState<Record<string, string>>({});
  const [stockTakeSearch, setStockTakeSearch] = useState('');

  // Variants state
  const [variantParentId, setVariantParentId] = useState('');
  const [variantLabel, setVariantLabel] = useState('');
  const [variantBarcode, setVariantBarcode] = useState('');
  const [variantPrice, setVariantPrice] = useState('');
  const [variantStock, setVariantStock] = useState('0');

  // Bills & Returns state
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [creditNotes, setCreditNotes] = useState<CreditNoteRecord[]>([]);
  const [billSearch, setBillSearch] = useState('');
  const [cancelBillTarget, setCancelBillTarget] = useState<BillRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [returnBill, setReturnBill] = useState<BillRecord | null>(null);
  const [returnQtys, setReturnQtys] = useState<Record<string, string>>({});
  const [returnReason, setReturnReason] = useState('');
  const [expandedBillId, setExpandedBillId] = useState<string | null>(null);

  // Ledger state
  const [ledgerRows, setLedgerRows] = useState<StockLedgerEntry[]>([]);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerFilter, setLedgerFilter] = useState<StockMovementType | 'all'>('all');
  const [loadingSubData, setLoadingSubData] = useState(false);

  const actor = useMemo(() => ({ name: actorName, role: userRole }), [actorName, userRole]);

  const loadProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const list = await listProducts();
      setProducts(list);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load products.');
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    listProducts()
      .then((list) => {
        if (!active) return;
        setProducts(list);
        setErrorMsg(null);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Could not load products.');
      })
      .finally(() => {
        if (active) setLoadingProducts(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadBillsAndReturns = useCallback(async () => {
    setLoadingSubData(true);
    try {
      const [bRes, cnRes] = await Promise.all([
        listBills({ search: billSearch, page: 1, pageSize: 40 }),
        listCreditNotes({ page: 1, pageSize: 25 }),
      ]);
      setBills(bRes.items);
      setCreditNotes(cnRes.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load bills.');
    } finally {
      setLoadingSubData(false);
    }
  }, [billSearch]);

  useEffect(() => {
    let active = true;
    if (subTab === 'bills-returns') {
      Promise.all([
        listBills({ search: billSearch, page: 1, pageSize: 40 }),
        listCreditNotes({ page: 1, pageSize: 25 }),
      ])
        .then(([bRes, cnRes]) => {
          if (!active) return;
          setBills(bRes.items);
          setCreditNotes(cnRes.items);
        })
        .catch((err) => {
          if (!active) return;
          setErrorMsg(err instanceof Error ? err.message : 'Could not load bills.');
        })
        .finally(() => {
          if (active) setLoadingSubData(false);
        });
    } else if (subTab === 'ledger') {
      listStockLedger({
        movementType: ledgerFilter,
        page: ledgerPage,
        pageSize: 30,
      })
        .then((res) => {
          if (!active) return;
          setLedgerRows(res.items);
          setLedgerTotal(res.total);
        })
        .catch((err) => {
          if (!active) return;
          setErrorMsg(err instanceof Error ? err.message : 'Could not load stock ledger.');
        })
        .finally(() => {
          if (active) setLoadingSubData(false);
        });
    }
    return () => {
      active = false;
    };
  }, [billSearch, ledgerFilter, ledgerPage, subTab]);

  const lowStockProducts = useMemo(
    () =>
      products
        .filter(isProductLowStock)
        .sort((a, b) => (a.stock_quantity ?? 0) - (b.stock_quantity ?? 0)),
    [products],
  );

  const variantGroups = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    const groups = new Map<string, { parent: Product; variants: Product[] }>();
    for (const p of products) {
      if (p.parent_product_id && byId.has(p.parent_product_id)) {
        const parent = byId.get(p.parent_product_id)!;
        const entry = groups.get(parent.id) ?? { parent, variants: [] };
        entry.variants.push(p);
        groups.set(parent.id, entry);
      }
    }
    return [...groups.values()];
  }, [products]);

  const lookupProductByCode = async (code: string): Promise<Product | null> => {
    const local = products.find((p) => p.barcode === code.trim());
    if (local) return local;
    return getProductByBarcode(code.trim());
  };

  const handleStockInScanOrLookup = async (code: string) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      const prod = await lookupProductByCode(code);
      if (!prod) {
        setErrorMsg(`No product found for barcode "${code}". Register it first.`);
        return;
      }
      setStockInBarcode(prod.barcode);
      setStockInProduct(prod);

      if (repeatPlusOne) {
        setSubmitting(true);
        const entry = await recordStockMovement({
          productId: prod.id,
          movementType: 'stock_in',
          quantity: 1,
          supplier: stockInSupplier || undefined,
          unitCost: stockInCost ? Number(stockInCost) : null,
          movementDate: stockInDate ? new Date(stockInDate).toISOString() : undefined,
          actor,
        });
        if (soundEnabled) playScanBeep();
        if (vibrationEnabled) triggerScanVibration(80);
        setNotice(`+1 received for "${prod.name}" (Stock: ${entry.balance_after})`);
        setStockInProduct({ ...prod, stock_quantity: entry.balance_after });
        await loadProducts();
        onInventoryChanged();
        setSubmitting(false);
      }
    } catch (err) {
      setSubmitting(false);
      setErrorMsg(err instanceof Error ? err.message : 'Stock lookup failed.');
    }
  };

  const handleStockInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockInProduct) {
      setErrorMsg('Select or scan a product first.');
      return;
    }
    const qty = Number(stockInQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setErrorMsg('Enter a quantity received greater than 0.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const entry = await recordStockMovement({
        productId: stockInProduct.id,
        movementType: 'stock_in',
        quantity: qty,
        supplier: stockInSupplier || undefined,
        unitCost: stockInCost ? Number(stockInCost) : null,
        movementDate: stockInDate ? new Date(stockInDate).toISOString() : undefined,
        actor,
      });
      setNotice(
        `Added +${qty} to "${stockInProduct.name}" (${entry.balance_before} -> ${entry.balance_after}).`,
      );
      setStockInProduct({ ...stockInProduct, stock_quantity: entry.balance_after });
      setStockInQty('1');
      await loadProducts();
      onInventoryChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Stock In failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjProductId) {
      setErrorMsg('Choose a product for adjustment.');
      return;
    }
    const delta = Number(adjDelta);
    if (!Number.isFinite(delta) || delta === 0) {
      setErrorMsg('Enter a non-zero quantity adjustment (e.g. -2 or +5).');
      return;
    }
    if (!adjReason.trim()) {
      setErrorMsg('A reason is mandatory for stock adjustments.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const entry = await recordStockMovement({
        productId: adjProductId,
        movementType: 'adjustment',
        quantity: delta,
        reason: `${adjTypeLabel}: ${adjReason.trim()}`,
        actor,
      });
      setNotice(`Adjustment saved (New balance: ${entry.balance_after}).`);
      setAdjDelta('');
      setAdjReason('');
      await loadProducts();
      onInventoryChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Adjustment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyStockTake = async (product: Product) => {
    const raw = stockTakeCounts[product.id];
    const counted = Number(raw);
    if (raw === undefined || raw.trim() === '' || !Number.isFinite(counted) || counted < 0) {
      setErrorMsg('Enter a valid non-negative physical count.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const entry = await recordStockMovement({
        productId: product.id,
        movementType: 'stock_take',
        quantity: counted,
        reason: `Stock-take count (system ${product.stock_quantity ?? 0} -> physical ${counted})`,
        actor,
      });
      setNotice(
        `Updated "${product.name}" to physical count ${entry.balance_after} (delta ${entry.quantity_delta >= 0 ? `+${entry.quantity_delta}` : entry.quantity_delta}).`,
      );
      await loadProducts();
      onInventoryChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Stock-take update failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    const parent = products.find((p) => p.id === variantParentId);
    if (!parent) {
      setErrorMsg('Select a parent product.');
      return;
    }
    if (!variantLabel.trim()) {
      setErrorMsg('Enter size / color / variant label (e.g. L / Navy Blue).');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const barcodeToUse =
        variantBarcode.trim() ||
        (await generateUniqueStoreEan13(async (c) => Boolean(await getProductByBarcode(c))));
      const priceNum = variantPrice.trim() ? Number(variantPrice) : parent.price;
      const stockNum = variantStock.trim() ? Number(variantStock) : 0;

      const created = await createProduct({
        barcode: barcodeToUse,
        name: parent.name,
        price: priceNum,
        gst_percent: parent.gst_percent,
        price_includes_gst: parent.price_includes_gst,
        category: parent.category ?? 'Clothes',
        brand: parent.brand,
        variant: variantLabel.trim(),
        sku: parent.sku ? `${parent.sku}-${variantLabel.trim().slice(0, 12)}` : null,
        hsn_code: parent.hsn_code,
        cost_price: parent.cost_price,
        stock_quantity: stockNum,
        unit: parent.unit ?? 'pcs',
        description: parent.description,
        image_url: parent.image_url,
        low_stock_threshold: parent.low_stock_threshold ?? 5,
        parent_product_id: parent.id,
      });

      setNotice(`Added variant "${created.name} (${created.variant})" with barcode ${created.barcode}.`);
      setVariantLabel('');
      setVariantBarcode('');
      setVariantPrice('');
      setVariantStock('0');
      await loadProducts();
      onInventoryChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create variant.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancelBill = async () => {
    if (!cancelBillTarget) return;
    if (!cancelReason.trim()) {
      setErrorMsg('A cancellation reason is required.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await cancelBill({
        billId: cancelBillTarget.id,
        reason: cancelReason,
        actor,
      });
      setNotice(`Cancelled ${cancelBillTarget.invoice_number} and restored stock.`);
      setCancelBillTarget(null);
      setCancelReason('');
      await Promise.all([loadBillsAndReturns(), loadProducts()]);
      onInventoryChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not cancel bill.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnBill) return;
    const selected = returnBill.items
      .map((item) => ({
        bill_item_id: item.id,
        quantity: Number(returnQtys[item.id] ?? 0),
      }))
      .filter((x) => Number.isFinite(x.quantity) && x.quantity > 0);

    if (selected.length === 0) {
      setErrorMsg('Enter return quantity (> 0) for at least one item.');
      return;
    }
    if (!returnReason.trim()) {
      setErrorMsg('Enter a return reason.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await processBillReturn({
        billId: returnBill.id,
        items: selected,
        reason: returnReason,
        actor,
      });
      setNotice(`Created Credit Note ${res.credit_note_number} and returned stock.`);
      setReturnBill(null);
      setReturnQtys({});
      setReturnReason('');
      await Promise.all([loadBillsAndReturns(), loadProducts()]);
      onInventoryChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not process return.');
    } finally {
      setSubmitting(false);
    }
  };

  const exportReorderList = (fmt: 'csv' | 'xls') => {
    const headers = ['Barcode', 'Product', 'Variant', 'Category', 'Current Stock', 'Threshold', 'Suggested Order Qty', 'Unit'];
    const rows = lowStockProducts.map((p) => {
      const cur = p.stock_quantity ?? 0;
      const th = p.low_stock_threshold ?? 5;
      return [
        p.barcode,
        p.name,
        p.variant ?? '',
        p.category ?? '',
        cur,
        th,
        Math.max(1, th * 2 - cur),
        p.unit ?? 'pcs',
      ];
    });
    if (fmt === 'csv') {
      exportTabularCsv('low-stock-reorder.csv', headers, rows);
    } else {
      exportTabularExcel('low-stock-reorder.xls', 'Low Stock', headers, rows);
    }
  };

  const stockTakeFiltered = useMemo(() => {
    const q = stockTakeSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 50);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          (p.variant?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 50);
  }, [products, stockTakeSearch]);

  const ledgerTotalPages = Math.max(1, Math.ceil(ledgerTotal / 30));

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="section-title">Inventory & Stock Control</h2>
            <p className="muted-text text-xs">
              Stock In, variants, low-stock alerts, returns/credit notes, and append-only stock ledger.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm touch-btn"
            onClick={() => void loadProducts()}
          >
            <RefreshCw size={14} className={loadingProducts ? 'spin-icon' : ''} />
            <span>Sync</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Inventory sections">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'stock-in'}
            className={`chip touch-btn ${subTab === 'stock-in' ? 'chip-active' : ''}`}
            onClick={() => setSubTab('stock-in')}
          >
            <PackagePlus size={14} className="mr-1 inline" />
            Stock In
          </button>

          {isAdmin ? (
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'adjustments'}
              className={`chip touch-btn ${subTab === 'adjustments' ? 'chip-active' : ''}`}
              onClick={() => setSubTab('adjustments')}
            >
              <ArrowDownUp size={14} className="mr-1 inline" />
              Adjustments
            </button>
          ) : null}

          {isAdmin ? (
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'stock-take'}
              className={`chip touch-btn ${subTab === 'stock-take' ? 'chip-active' : ''}`}
              onClick={() => setSubTab('stock-take')}
            >
              <ClipboardCheck size={14} className="mr-1 inline" />
              Stock-take
            </button>
          ) : null}

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'variants'}
            className={`chip touch-btn ${subTab === 'variants' ? 'chip-active' : ''}`}
            onClick={() => setSubTab('variants')}
          >
            <Layers size={14} className="mr-1 inline" />
            Variants
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'low-stock'}
            className={`chip touch-btn ${subTab === 'low-stock' ? 'chip-active' : ''}`}
            onClick={() => setSubTab('low-stock')}
          >
            <AlertTriangle size={14} className="mr-1 inline" />
            Low Stock ({lowStockProducts.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'bills-returns'}
            className={`chip touch-btn ${subTab === 'bills-returns' ? 'chip-active' : ''}`}
            onClick={() => setSubTab('bills-returns')}
          >
            <RotateCcw size={14} className="mr-1 inline" />
            Bills & Returns
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'ledger'}
            className={`chip touch-btn ${subTab === 'ledger' ? 'chip-active' : ''}`}
            onClick={() => setSubTab('ledger')}
          >
            Ledger
          </button>
        </div>

        {notice ? (
          <div role="status" aria-live="polite" className="alert alert-info flex items-center gap-2 text-xs">
            <Check size={15} />
            <span>{notice}</span>
          </div>
        ) : null}

        {errorMsg ? (
          <div role="alert" className="alert alert-error text-xs">
            {errorMsg}
          </div>
        ) : null}
      </div>

      {/* 1. STOCK IN */}
      {subTab === 'stock-in' ? (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="section-title text-sm">Receive Stock (Stock In)</h3>
            <label className="checkbox-row text-xs">
              <input
                type="checkbox"
                className="toggle-checkbox"
                checked={repeatPlusOne}
                onChange={(e) => setRepeatPlusOne(e.target.checked)}
              />
              <span>Scan repeatedly to add +1 each</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="field-group">
              <label className="field-label">Scan or enter barcode</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  className="input font-mono touch-input"
                  placeholder="Barcode…"
                  value={stockInBarcode}
                  onChange={(e) => setStockInBarcode(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary touch-btn"
                  onClick={() => setScanModalTarget('stock-in')}
                  aria-label="Scan barcode for stock in"
                >
                  <ScanLine size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-primary touch-btn"
                  onClick={() => void handleStockInScanOrLookup(stockInBarcode)}
                >
                  Find
                </button>
              </div>
            </div>

            <label className="field-group">
              <span>Or pick product</span>
              <select
                className="input touch-input"
                value={stockInProduct?.id ?? ''}
                onChange={(e) => {
                  const found = products.find((p) => p.id === e.target.value) ?? null;
                  setStockInProduct(found);
                  if (found) setStockInBarcode(found.barcode);
                }}
              >
                <option value="">Select product…</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.variant ? ` (${p.variant})` : ''} (Stock: {p.stock_quantity ?? 0})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {stockInProduct ? (
            <form onSubmit={(e) => void handleStockInSubmit(e)} className="space-y-3 rounded-md border border-subtle p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm">
                    {stockInProduct.name}
                    {stockInProduct.variant ? ` (${stockInProduct.variant})` : ''}
                  </div>
                  <div className="muted-text text-xs font-mono">{stockInProduct.barcode}</div>
                </div>
                <span className="badge badge-accent">
                  Current stock: {stockInProduct.stock_quantity ?? 0} {stockInProduct.unit ?? 'pcs'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <label className="field-group">
                  <span>Quantity received *</span>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    className="input touch-input"
                    value={stockInQty}
                    onChange={(e) => setStockInQty(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span>Supplier (optional)</span>
                  <input
                    type="text"
                    className="input touch-input"
                    placeholder="Supplier name"
                    value={stockInSupplier}
                    onChange={(e) => setStockInSupplier(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span>Cost price ₹ (optional)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="input touch-input"
                    placeholder="Unit cost"
                    value={stockInCost}
                    onChange={(e) => setStockInCost(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span>Received date</span>
                  <input
                    type="date"
                    className="input touch-input"
                    value={stockInDate}
                    onChange={(e) => setStockInDate(e.target.value)}
                  />
                </label>
              </div>

              <button type="submit" className="btn btn-primary touch-btn" disabled={submitting}>
                <Plus size={16} />
                <span>{submitting ? 'Updating stock…' : 'Add to Stock'}</span>
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      {/* 2. ADJUSTMENTS (ADMIN ONLY) */}
      {subTab === 'adjustments' && isAdmin ? (
        <form onSubmit={(e) => void handleAdjustmentSubmit(e)} className="card space-y-3">
          <h3 className="section-title text-sm">Stock Adjustment (Damage / Loss / Correction)</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="field-group">
              <span>Product *</span>
              <div className="flex gap-2">
                <select
                  className="input touch-input"
                  value={adjProductId}
                  onChange={(e) => setAdjProductId(e.target.value)}
                >
                  <option value="">Select product…</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.variant ? ` (${p.variant})` : ''} (Stock: {p.stock_quantity ?? 0})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-secondary touch-btn"
                  aria-label="Scan for adjustment"
                  onClick={() => setScanModalTarget('adjustment')}
                >
                  <ScanLine size={16} />
                </button>
              </div>
            </label>

            <label className="field-group">
              <span>Adjustment type</span>
              <select
                className="input touch-input"
                value={adjTypeLabel}
                onChange={(e) => setAdjTypeLabel(e.target.value)}
              >
                <option value="Damage">Damage</option>
                <option value="Loss / Shrinkage">Loss / Shrinkage</option>
                <option value="Correction">Correction</option>
              </select>
            </label>

            <label className="field-group">
              <span>Quantity change (e.g. -2 or +5) *</span>
              <input
                type="number"
                step="0.001"
                className="input touch-input"
                placeholder="-1"
                value={adjDelta}
                onChange={(e) => setAdjDelta(e.target.value)}
              />
            </label>
          </div>

          <label className="field-group">
            <span>Mandatory reason *</span>
            <input
              type="text"
              className="input touch-input"
              placeholder="e.g., Torn packaging found during shelf check"
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
            />
          </label>

          <button type="submit" className="btn btn-primary touch-btn" disabled={submitting}>
            Save Adjustment
          </button>
        </form>
      ) : null}

      {/* 3. STOCK-TAKE MODE (ADMIN ONLY) */}
      {subTab === 'stock-take' && isAdmin ? (
        <div className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="section-title text-sm">Stock-take Physical Count</h3>
              <p className="muted-text text-xs">
                Scan or search an item, enter physical stock, and apply variance in one tap.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm touch-btn"
              onClick={() => setScanModalTarget('stock-take')}
            >
              <ScanLine size={15} />
              <span>Scan item</span>
            </button>
          </div>

          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-60" />
            <input
              type="search"
              className="input pl-9 touch-input"
              placeholder="Filter items by name or barcode…"
              value={stockTakeSearch}
              onChange={(e) => setStockTakeSearch(e.target.value)}
            />
          </div>

          {stockTakeFiltered.length === 0 ? (
            <p className="muted-text text-sm py-4 text-center">No matching items.</p>
          ) : (
            <ul className="space-y-2">
              {stockTakeFiltered.map((p) => {
                const sys = p.stock_quantity ?? 0;
                const rawVal = stockTakeCounts[p.id] ?? '';
                const parsed = rawVal !== '' ? Number(rawVal) : null;
                const diff = parsed !== null && Number.isFinite(parsed) ? parsed - sys : null;
                return (
                  <li key={p.id} className="bill-list-row flex-wrap">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm">
                        {p.name}
                        {p.variant ? ` (${p.variant})` : ''}
                      </div>
                      <div className="muted-text text-xs font-mono">
                        {p.barcode} · System: {sys} {p.unit ?? 'pcs'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        className="input w-24"
                        aria-label={`Physical count for ${p.name}`}
                        placeholder={String(sys)}
                        value={rawVal}
                        onChange={(e) =>
                          setStockTakeCounts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                      />
                      {diff !== null ? (
                        <span className={`badge ${diff === 0 ? 'badge-success' : 'badge-accent'}`}>
                          {diff >= 0 ? `+${diff}` : diff}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm touch-btn"
                        disabled={submitting || diff === null || diff === 0}
                        onClick={() => void handleApplyStockTake(p)}
                      >
                        Apply
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {/* 4. VARIANTS */}
      {subTab === 'variants' ? (
        <div className="space-y-4">
          <form onSubmit={(e) => void handleCreateVariant(e)} className="card space-y-3">
            <h3 className="section-title text-sm">Add Size / Color Variant Under a Product</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="field-group">
                <span>Parent product *</span>
                <select
                  className="input touch-input"
                  value={variantParentId}
                  onChange={(e) => setVariantParentId(e.target.value)}
                >
                  <option value="">Select parent product…</option>
                  {products
                    .filter((p) => !p.parent_product_id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.category ?? 'General'})
                      </option>
                    ))}
                </select>
              </label>

              <label className="field-group">
                <span>Size / Color / Variant *</span>
                <input
                  type="text"
                  className="input touch-input"
                  placeholder="e.g., M / Black"
                  value={variantLabel}
                  onChange={(e) => setVariantLabel(e.target.value)}
                />
              </label>

              <label className="field-group">
                <span>Variant barcode (leave blank to auto-generate EAN-13)</span>
                <input
                  type="text"
                  className="input font-mono touch-input"
                  placeholder="Scan or auto-generate"
                  value={variantBarcode}
                  onChange={(e) => setVariantBarcode(e.target.value)}
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="field-group">
                  <span>Price ₹ (optional)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="input touch-input"
                    placeholder="Same as parent"
                    value={variantPrice}
                    onChange={(e) => setVariantPrice(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span>Opening stock</span>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    className="input touch-input"
                    value={variantStock}
                    onChange={(e) => setVariantStock(e.target.value)}
                  />
                </label>
              </div>
            </div>

            <button type="submit" className="btn btn-primary touch-btn" disabled={submitting}>
              <Plus size={16} />
              <span>Create Variant</span>
            </button>
          </form>

          <div className="card space-y-3">
            <h3 className="section-title text-sm">Grouped Product Variants ({variantGroups.length})</h3>
            {variantGroups.length === 0 ? (
              <p className="muted-text text-sm py-4 text-center">
                No grouped variants yet. Add a size/color variant above or link variants in Product Edit.
              </p>
            ) : (
              <div className="space-y-3">
                {variantGroups.map(({ parent, variants }) => (
                  <div key={parent.id} className="rounded-md border border-subtle p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-sm">{parent.name}</div>
                      <span className="badge badge-accent">
                        Total stock:{' '}
                        {(parent.stock_quantity ?? 0) +
                          variants.reduce((acc, v) => acc + (v.stock_quantity ?? 0), 0)}
                      </span>
                    </div>
                    <ul className="space-y-1.5">
                      <li className="bill-list-row text-xs">
                        <span>Base ({parent.variant || 'Default'}) · <span className="font-mono">{parent.barcode}</span></span>
                        <span>{formatInr(parent.price)} · Stock: {parent.stock_quantity ?? 0}</span>
                      </li>
                      {variants.map((v) => (
                        <li key={v.id} className="bill-list-row text-xs">
                          <span>
                            <strong>{v.variant || 'Variant'}</strong> · <span className="font-mono">{v.barcode}</span>
                          </span>
                          <span>{formatInr(v.price)} · Stock: {v.stock_quantity ?? 0}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* 5. LOW STOCK */}
      {subTab === 'low-stock' ? (
        <div className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="section-title text-sm">Low Stock Alerts ({lowStockProducts.length})</h3>
              <p className="muted-text text-xs">
                Items at or below their configured low-stock threshold (default 5).
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-secondary btn-sm touch-btn"
                disabled={lowStockProducts.length === 0}
                onClick={() => exportReorderList('csv')}
              >
                <FileSpreadsheet size={14} />
                <span>Reorder CSV</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm touch-btn"
                disabled={lowStockProducts.length === 0}
                onClick={() => exportReorderList('xls')}
              >
                <FileSpreadsheet size={14} />
                <span>Reorder Excel</span>
              </button>
            </div>
          </div>

          {lowStockProducts.length === 0 ? (
            <p className="muted-text text-sm py-6 text-center">
              All tracked products are above their low-stock thresholds.
            </p>
          ) : (
            <ul className="space-y-2">
              {lowStockProducts.map((p) => (
                <li key={p.id} className="bill-list-row flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm">
                      {p.name}
                      {p.variant ? ` (${p.variant})` : ''}
                    </div>
                    <div className="muted-text text-xs font-mono">
                      {p.barcode} · Threshold: {p.low_stock_threshold ?? 5}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="badge badge-error">
                      {p.stock_quantity ?? 0} {p.unit ?? 'pcs'} left
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm touch-btn"
                      onClick={() => {
                        setStockInProduct(p);
                        setStockInBarcode(p.barcode);
                        setSubTab('stock-in');
                      }}
                    >
                      Restock
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {/* 6. BILLS & RETURNS / CREDIT NOTES */}
      {subTab === 'bills-returns' ? (
        <div className="space-y-4">
          <div className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="section-title text-sm">Past Invoices, Cancellations & Returns</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setScanModalTarget('return-item')}
              >
                <ScanLine size={14} />
                <span>Scan item to return</span>
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="search"
                className="input touch-input"
                placeholder="Search invoice # (INV-...) or customer…"
                value={billSearch}
                onChange={(e) => setBillSearch(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary touch-btn"
                onClick={() => void loadBillsAndReturns()}
              >
                Search
              </button>
            </div>

            {loadingSubData ? (
              <div className="flex justify-center py-6">
                <Loader2 size={18} className="spin-icon" />
              </div>
            ) : bills.length === 0 ? (
              <p className="muted-text text-sm py-6 text-center">No invoices recorded yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {bills.map((bill) => (
                  <li key={bill.id} className="rounded-md border border-subtle p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-sm">{bill.invoice_number}</span>{' '}
                        <span
                          className={`badge ${
                            bill.status === 'cancelled' ? 'badge-error' : 'badge-success'
                          }`}
                        >
                          {bill.status}
                        </span>{' '}
                        <span className="badge">{bill.payment_mode.toUpperCase()}</span>
                      </div>
                      <div className="font-semibold text-sm">{formatInr(bill.grand_total)}</div>
                    </div>

                    <div className="muted-text text-xs">
                      {new Date(bill.created_at).toLocaleString()} · By {bill.created_by}
                      {bill.customer_name ? ` · ${bill.customer_name}` : ''}
                      {bill.cancel_reason ? ` · Cancel reason: ${bill.cancel_reason}` : ''}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          setExpandedBillId((cur) => (cur === bill.id ? null : bill.id))
                        }
                      >
                        {expandedBillId === bill.id ? (
                          <ChevronUp size={14} />
                        ) : (
                          <ChevronDown size={14} />
                        )}
                        <span>Items ({bill.items.length})</span>
                      </button>

                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => exportInvoicePdf(bill)}
                      >
                        <FileText size={14} />
                        <span>Invoice PDF</span>
                      </button>

                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => printThermalInvoice(bill, 80)}
                      >
                        <Printer size={14} />
                        <span>Print 80mm</span>
                      </button>

                      {bill.status === 'finalized' ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setReturnBill(bill);
                            setReturnQtys({});
                            setReturnReason('');
                          }}
                        >
                          <RotateCcw size={14} />
                          <span>Return items</span>
                        </button>
                      ) : null}

                      {bill.status === 'finalized' && isAdmin ? (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => {
                            setCancelBillTarget(bill);
                            setCancelReason('');
                          }}
                        >
                          <XCircle size={14} />
                          <span>Cancel bill</span>
                        </button>
                      ) : null}
                    </div>

                    {expandedBillId === bill.id && bill.items.length > 0 ? (
                      <ul className="space-y-1 border-t pt-2">
                        {bill.items.map((it) => (
                          <li key={it.id} className="bill-list-row text-xs">
                            <span>
                              <strong>
                                {it.product_name}
                                {it.variant ? ` (${it.variant})` : ''}
                              </strong>{' '}
                              · Qty {it.quantity}
                              {it.returned_quantity > 0 ? ` (Returned ${it.returned_quantity})` : ''}
                            </span>
                            <span>
                              GST {it.gst_percent}% · {formatInr(it.line_total)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {cancelBillTarget ? (
            <div
              className="barcode-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Cancel bill confirmation"
              onClick={(e) => {
                if (e.target === e.currentTarget) setCancelBillTarget(null);
              }}
            >
              <div className="barcode-modal-sheet space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="section-title text-sm">
                    Cancel Invoice {cancelBillTarget.invoice_number}
                  </h4>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Close cancel dialog"
                    onClick={() => setCancelBillTarget(null)}
                  >
                    <X size={16} />
                  </button>
                </div>
                <p className="muted-text text-xs">
                  Cancelling restores remaining sold stock to inventory and logs an audit entry.
                </p>
                <input
                  type="text"
                  className="input touch-input"
                  placeholder="Mandatory cancellation reason…"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn btn-danger touch-btn flex-1"
                    disabled={submitting}
                    onClick={() => void handleConfirmCancelBill()}
                  >
                    Confirm Cancel & Restore Stock
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary touch-btn"
                    onClick={() => setCancelBillTarget(null)}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {returnBill ? (
            <div
              className="barcode-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Return bill items"
              onClick={(e) => {
                if (e.target === e.currentTarget) setReturnBill(null);
              }}
            >
              <form
                onSubmit={(e) => void handleSubmitReturn(e)}
                className="barcode-modal-sheet space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="section-title text-sm">
                    Return Items from {returnBill.invoice_number}
                  </h4>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Close return dialog"
                    onClick={() => setReturnBill(null)}
                  >
                    <X size={16} />
                  </button>
                </div>
                <ul className="space-y-2 max-h-56 overflow-y-auto">
                  {returnBill.items.map((item) => {
                    const remaining = item.quantity - item.returned_quantity;
                    return (
                      <li key={item.id} className="bill-list-row">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-sm">{item.product_name}</div>
                          <div className="muted-text text-xs">
                            Sold: {item.quantity} · Already returned: {item.returned_quantity} · Returnable: {remaining}
                          </div>
                        </div>
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          max={remaining}
                          className="input w-24"
                          aria-label={`Return qty for ${item.product_name}`}
                          disabled={remaining <= 0}
                          value={returnQtys[item.id] ?? ''}
                          onChange={(e) =>
                            setReturnQtys((p) => ({ ...p, [item.id]: e.target.value }))
                          }
                        />
                      </li>
                    );
                  })}
                </ul>
                <input
                  type="text"
                  className="input touch-input"
                  placeholder="Return reason (mandatory)…"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="btn btn-primary touch-btn flex-1"
                    disabled={submitting}
                  >
                    Process Return & Issue Credit Note
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary touch-btn"
                    onClick={() => setReturnBill(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          ) : null}

          {creditNotes.length > 0 ? (
            <div className="card space-y-2">
              <h4 className="section-title text-sm">Credit Notes ({creditNotes.length})</h4>
              <ul className="space-y-2">
                {creditNotes.map((cn) => (
                  <li key={cn.id} className="bill-list-row flex-wrap">
                    <div className="min-w-0 flex-1">
                      <div className="font-mono font-semibold text-sm">
                        {cn.credit_note_number} (for {cn.invoice_number})
                      </div>
                      <div className="muted-text text-xs">
                        {new Date(cn.created_at).toLocaleString()} · {cn.reason}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{formatInr(cn.grand_total)}</span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => exportCreditNotePdf(cn)}
                      >
                        <FileText size={14} />
                        <span>Credit Note PDF</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 7. STOCK LEDGER */}
      {subTab === 'ledger' ? (
        <div className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="section-title text-sm">Append-Only Stock Ledger ({ledgerTotal})</h3>
              <p className="muted-text text-xs">
                Every sale, cancellation, stock-in, adjustment, stock-take, and return.
              </p>
            </div>
            <select
              className="input w-40"
              aria-label="Filter ledger by movement type"
              value={ledgerFilter}
              onChange={(e) => {
                setLedgerPage(1);
                setLedgerFilter(e.target.value as StockMovementType | 'all');
              }}
            >
              <option value="all">All movements</option>
              <option value="sale">Sale</option>
              <option value="sale_cancel">Sale Cancel</option>
              <option value="stock_in">Stock In</option>
              <option value="adjustment">Adjustment</option>
              <option value="stock_take">Stock-take</option>
              <option value="return">Return</option>
            </select>
          </div>

          {loadingSubData ? (
            <div className="flex justify-center py-6">
              <Loader2 size={18} className="spin-icon" />
            </div>
          ) : ledgerRows.length === 0 ? (
            <p className="muted-text text-sm py-6 text-center">No stock movements recorded yet.</p>
          ) : (
            <ul className="space-y-2">
              {ledgerRows.map((row) => (
                <li key={row.id} className="bill-list-row flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="badge badge-accent">{row.movement_type}</span>
                      <span className="font-semibold text-sm">
                        {row.product?.name ?? row.product_id}
                        {row.product?.variant ? ` (${row.product.variant})` : ''}
                      </span>
                    </div>
                    <div className="muted-text text-xs">
                      {new Date(row.movement_date).toLocaleString()} · By {row.actor_name} ({row.actor_role})
                      {row.reference_id ? ` · Ref: ${row.reference_id}` : ''}
                      {row.reason ? ` · ${row.reason}` : ''}
                      {row.supplier ? ` · Supplier: ${row.supplier}` : ''}
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs shrink-0">
                    <div className="font-semibold">
                      {row.quantity_delta >= 0 ? `+${row.quantity_delta}` : row.quantity_delta}
                    </div>
                    <div className="muted-text">
                      {row.balance_before} → {row.balance_after}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {ledgerTotalPages > 1 ? (
            <div className="flex items-center justify-between pt-2">
              <span className="muted-text text-xs">
                Page {ledgerPage} of {ledgerTotalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={ledgerPage <= 1}
                  onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={ledgerPage >= ledgerTotalPages}
                  onClick={() => setLedgerPage((p) => Math.min(ledgerTotalPages, p + 1))}
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {scanModalTarget ? (
        <BarcodeScanModal
          onClose={() => setScanModalTarget(null)}
          onScanned={(code) => {
            const target = scanModalTarget;
            setScanModalTarget(null);
            if (target === 'stock-in') {
              void handleStockInScanOrLookup(code);
            } else if (target === 'adjustment') {
              const found = products.find((p) => p.barcode === code.trim());
              if (found) setAdjProductId(found.id);
              else setErrorMsg(`No product found for barcode "${code}".`);
            } else if (target === 'stock-take') {
              setStockTakeSearch(code);
            } else if (target === 'return-item') {
              const matchingBill = bills.find(
                (b) =>
                  b.status === 'finalized' &&
                  b.items.some((it) => it.barcode === code.trim() && it.quantity > it.returned_quantity),
              );
              if (matchingBill) {
                setReturnBill(matchingBill);
                const item = matchingBill.items.find((it) => it.barcode === code.trim());
                if (item) {
                  setReturnQtys({ [item.id]: '1' });
                }
              } else {
                setErrorMsg(`No finalized recent invoice found containing barcode "${code}".`);
              }
            }
          }}
        />
      ) : null}
    </div>
  );
}
