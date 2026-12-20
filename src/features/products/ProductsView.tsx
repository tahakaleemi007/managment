import {
  FileSpreadsheet,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ProductCard } from '@/components/ProductCard';
import { ProductForm } from '@/components/ProductForm';
import {
  deleteProduct,
  importProductsBatch,
  listProducts,
} from '@/lib/productsApi';
import {
  parseProductsCsv,
  productsToCsv,
  productsToExcelXml,
  type CsvImportParseResult,
} from '@/lib/productValidation';
import { downloadBlob } from '@/lib/storage';
import { PRODUCT_CATEGORIES, type BillListItem, type Product } from '@/types/product';

interface ProductsViewProps {
  refreshSignal?: number;
  billItems: BillListItem[];
  onAddToBill: (product: Product) => void;
  onProductUpdated?: (product: Product) => void;
  onProductDeleted?: (productId: string) => void;
}

type SortMode = 'recent' | 'name' | 'price-asc' | 'price-desc';

export function ProductsView({
  refreshSignal = 0,
  billItems,
  onAddToBill,
  onProductUpdated,
  onProductDeleted,
}: ProductsViewProps) {
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<SortMode>('recent');

  const [formMode, setFormMode] = useState<
    | { kind: 'closed' }
    | { kind: 'create' }
    | { kind: 'edit'; product: Product }
  >({ kind: 'closed' });
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [csvPreview, setCsvPreview] = useState<CsvImportParseResult | null>(null);
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update'>('skip');
  const [importing, setImporting] = useState(false);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await listProducts();
      setProducts(list);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to load products from database.',
      );
    } finally {
      setLoading(false);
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
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to load products from database.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshSignal]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(PRODUCT_CATEGORIES);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return [...set];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => {
      if (categoryFilter !== 'all' && (p.category ?? '') !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.brand?.toLowerCase().includes(q) ?? false) ||
        (p.sku?.toLowerCase().includes(q) ?? false)
      );
    });

    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (sortBy === 'price-asc') {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price-desc') {
      return [...list].sort((a, b) => b.price - a.price);
    }
    return [...list].sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
    );
  }, [categoryFilter, products, query, sortBy]);

  const handleSaved = (saved: Product, mode: 'create' | 'update') => {
    setProducts((prev) => {
      const exists = prev.some((p) => p.id === saved.id);
      if (exists) {
        return prev.map((p) => (p.id === saved.id ? saved : p));
      }
      return [saved, ...prev];
    });
    if (mode === 'update') {
      onProductUpdated?.(saved);
    }
    setFormMode({ kind: 'closed' });
    setNotice(mode === 'create' ? `Registered "${saved.name}".` : `Updated "${saved.name}".`);
  };

  const handleDelete = async (product: Product) => {
    setDeletingId(product.id);
    setErrorMsg(null);
    try {
      await deleteProduct(product.id);
      setProducts((prev) => prev.filter((p) => p.id !== product.id));
      onProductDeleted?.(product.id);
      setNotice(`Deleted "${product.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete product.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    const csv = productsToCsv(filteredProducts);
    downloadBlob('products-inventory.csv', new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  };

  const handleExportExcel = () => {
    const xml = productsToExcelXml(filteredProducts);
    downloadBlob(
      'products-inventory.xls',
      new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' }),
    );
  };

  const handleCsvSelected = async (file: File) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      const text = await file.text();
      const parsed = parseProductsCsv(text);
      setCsvPreview(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not read CSV file.');
    }
  };

  const handleConfirmImport = async () => {
    if (!csvPreview || csvPreview.validRows.length === 0) return;
    setImporting(true);
    setErrorMsg(null);
    try {
      const res = await importProductsBatch(csvPreview.validRows, duplicateMode);
      const parts = [`Imported ${res.importedCount} product(s).`];
      if (res.skippedDuplicates.length > 0) {
        parts.push(`Skipped ${res.skippedDuplicates.length} duplicate(s).`);
      }
      if (res.failedRows.length > 0) {
        parts.push(`${res.failedRows.length} row(s) failed server validation.`);
      }
      setNotice(parts.join(' '));
      setCsvPreview(null);
      await fetchProducts();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setImporting(false);
    }
  };

  const getBillQty = (productId: string) =>
    billItems.find((item) => item.product.id === productId)?.quantity ?? 0;

  return (
    <div className="space-y-4">
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="section-title">Products Inventory ({products.length})</h2>
            <p className="muted-text text-xs">
              Synced with database. Search by name or barcode, filter by category, or bulk CSV import/export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary touch-btn"
              onClick={() => setFormMode({ kind: 'create' })}
            >
              <Plus size={16} aria-hidden="true" />
              <span>Add product</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary touch-btn"
              disabled={loading}
              onClick={() => void fetchProducts()}
              aria-label="Refresh product list"
            >
              <RefreshCw size={15} className={loading ? 'spin-icon' : ''} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="relative sm:col-span-6">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-60"
            />
            <input
              type="search"
              className="input pl-9 touch-input"
              aria-label="Search products by name or barcode"
              placeholder="Search by name, barcode, brand, or SKU…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <select
            className="input touch-input sm:col-span-3"
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">All categories</option>
            {categoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            className="input touch-input sm:col-span-3"
            aria-label="Sort products"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
          >
            <option value="recent">Sort: Recent first</option>
            <option value="name">Sort: Name (A–Z)</option>
            <option value="price-asc">Sort: Price (Low–High)</option>
            <option value="price-desc">Sort: Price (High–Low)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-secondary btn-sm touch-btn"
            disabled={filteredProducts.length === 0}
            onClick={handleExportCsv}
          >
            <FileSpreadsheet size={14} aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm touch-btn"
            disabled={filteredProducts.length === 0}
            onClick={handleExportExcel}
          >
            <FileSpreadsheet size={14} aria-hidden="true" />
            <span>Export Excel (.xls)</span>
          </button>

          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            aria-label="Import products from CSV"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleCsvSelected(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm touch-btn"
            onClick={() => csvInputRef.current?.click()}
          >
            <Upload size={14} aria-hidden="true" />
            <span>Import CSV</span>
          </button>
        </div>

        {notice ? (
          <div role="status" className="alert alert-info text-xs">
            {notice}
          </div>
        ) : null}

        {errorMsg ? (
          <div role="alert" className="alert alert-error flex flex-wrap items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void fetchProducts()}
            >
              Retry
            </button>
          </div>
        ) : null}
      </div>

      {csvPreview ? (
        <div className="card space-y-3" role="region" aria-label="CSV import preview">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="section-title text-sm">CSV Import Preview</h3>
            <div className="flex gap-2 text-xs">
              <span className="badge badge-success">{csvPreview.validRows.length} valid</span>
              {csvPreview.invalidRows.length > 0 ? (
                <span className="badge badge-error">{csvPreview.invalidRows.length} invalid</span>
              ) : null}
            </div>
          </div>

          {csvPreview.invalidRows.length > 0 ? (
            <ul className="space-y-1 max-h-40 overflow-y-auto text-xs text-error">
              {csvPreview.invalidRows.map((err) => (
                <li key={`${err.rowNumber}-${err.barcode}`}>
                  Row {err.rowNumber} ({err.barcode || 'no barcode'}): {err.reason}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="field-group">
              <span className="text-xs">If barcode already exists:</span>
              <select
                className="input"
                value={duplicateMode}
                onChange={(e) => setDuplicateMode(e.target.value as 'skip' | 'update')}
              >
                <option value="skip">Skip existing barcodes</option>
                <option value="update">Update existing products</option>
              </select>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn btn-primary touch-btn"
                disabled={importing || csvPreview.validRows.length === 0}
                onClick={() => void handleConfirmImport()}
              >
                {importing ? 'Importing…' : `Import ${csvPreview.validRows.length} product(s)`}
              </button>
              <button
                type="button"
                className="btn btn-secondary touch-btn"
                disabled={importing}
                onClick={() => setCsvPreview(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {formMode.kind !== 'closed' ? (
        <ProductForm
          key={formMode.kind === 'edit' ? formMode.product.id : 'create'}
          existingProduct={formMode.kind === 'edit' ? formMode.product : null}
          barcodeLocked={false}
          onSaved={handleSaved}
          onOpenExisting={(existing) => setFormMode({ kind: 'edit', product: existing })}
          onCancel={() => setFormMode({ kind: 'closed' })}
        />
      ) : null}

      {loading ? (
        <div className="card flex items-center justify-center gap-2 py-10">
          <Loader2 size={18} className="spin-icon" aria-hidden="true" />
          <span className="muted-text text-sm">Loading products…</span>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="card space-y-3 py-10 text-center">
          <Package size={30} className="mx-auto opacity-60" aria-hidden="true" />
          <p className="muted-text text-sm">
            {products.length === 0
              ? 'No products registered yet. Scan a barcode or click "Add product" to register your first item.'
              : 'No products match your search or category filter.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {filteredProducts.map((product) => (
            <li key={product.id}>
              <ProductCard
                product={product}
                billQuantity={getBillQty(product.id)}
                onAddToBill={(p) => {
                  onAddToBill(p);
                  setNotice(`Added "${p.name}" to bill/list.`);
                }}
                onEdit={(p) => setFormMode({ kind: 'edit', product: p })}
                onDelete={handleDelete}
                deleting={deletingId === product.id}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
