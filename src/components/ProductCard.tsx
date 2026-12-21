import {
  Edit3,
  Package,
  Plus,
  QrCode,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { calculateGstBreakdown, formatInr } from '@/lib/gst';
import { isProductLowStock } from '@/lib/inventoryApi';
import type { Product } from '@/types/product';

interface ProductCardProps {
  product: Product;
  billQuantity?: number;
  onEdit?: (product: Product) => void;
  onAddToBill?: (product: Product) => void;
  onScanNext?: () => void;
  onDelete?: (product: Product) => Promise<void> | void;
  deleting?: boolean;
  compact?: boolean;
}

/**
 * Reusable product summary card showing pricing, GST breakup, and shop actions.
 */
export function ProductCard({
  product,
  billQuantity = 0,
  onEdit,
  onAddToBill,
  onScanNext,
  onDelete,
  deleting = false,
  compact = false,
}: ProductCardProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const gst = calculateGstBreakdown(
    product.price,
    product.gst_percent,
    product.price_includes_gst,
  );

  return (
    <article className="product-card space-y-3" aria-label={`Product ${product.name}`}>
      <div className="flex items-start gap-3">
        {product.image_url ? (
          <img
            src={product.image_url}
            alt={product.name}
            width={56}
            height={56}
            className="product-thumb"
            loading="lazy"
          />
        ) : (
          <div className="product-thumb product-thumb-placeholder" aria-hidden="true">
            <Package size={22} />
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="product-card-title">{product.name}</h3>
            <span className="product-price-pill">{formatInr(gst.totalPrice)}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="badge badge-accent font-mono">
              <QrCode size={12} aria-hidden="true" className="mr-1" />
              {product.barcode}
            </span>
            <span className="badge">
              GST {product.gst_percent}% ({product.price_includes_gst ? 'Incl.' : 'Excl.'})
            </span>
            {product.category ? <span className="badge">{product.category}</span> : null}
            {product.brand ? <span className="badge">{product.brand}</span> : null}
            {product.variant ? <span className="badge">{product.variant}</span> : null}
            {isProductLowStock(product) ? (
              <span className="badge badge-error">
                Low stock ({product.stock_quantity} {product.unit ?? 'pcs'})
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="gst-mini-grid">
        <div>
          <span className="muted-text text-xs">Base price</span>
          <div className="font-semibold text-sm">{formatInr(gst.basePrice)}</div>
        </div>
        <div>
          <span className="muted-text text-xs">GST ({product.gst_percent}%)</span>
          <div className="font-semibold text-sm">{formatInr(gst.gstAmount)}</div>
        </div>
        <div>
          <span className="muted-text text-xs">Price incl. GST</span>
          <div className="font-semibold text-sm">{formatInr(gst.totalPrice)}</div>
        </div>
      </div>

      {!compact &&
      (product.stock_quantity !== null ||
        product.sku ||
        product.hsn_code ||
        product.cost_price !== null ||
        product.description) ? (
        <dl className="parsed-fields">
          {product.stock_quantity !== null ? (
            <div className="parsed-field-row">
              <dt>Stock</dt>
              <dd>
                {product.stock_quantity} {product.unit ?? 'pcs'}
              </dd>
            </div>
          ) : null}
          {product.sku ? (
            <div className="parsed-field-row">
              <dt>SKU</dt>
              <dd className="font-mono">{product.sku}</dd>
            </div>
          ) : null}
          {product.hsn_code ? (
            <div className="parsed-field-row">
              <dt>HSN</dt>
              <dd className="font-mono">{product.hsn_code}</dd>
            </div>
          ) : null}
          {product.cost_price !== null ? (
            <div className="parsed-field-row">
              <dt>Cost price</dt>
              <dd>{formatInr(product.cost_price)}</dd>
            </div>
          ) : null}
          {product.description ? (
            <div className="parsed-field-row">
              <dt>Notes</dt>
              <dd>{product.description}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {onAddToBill ? (
          <button
            type="button"
            className="btn btn-primary touch-btn"
            onClick={() => onAddToBill(product)}
          >
            <Plus size={16} aria-hidden="true" />
            <span>
              {billQuantity > 0 ? `Add to bill (${billQuantity} in list)` : 'Add to bill/list'}
            </span>
          </button>
        ) : null}

        {onEdit ? (
          <button
            type="button"
            className="btn btn-secondary touch-btn"
            onClick={() => onEdit(product)}
          >
            <Edit3 size={16} aria-hidden="true" />
            <span>Edit</span>
          </button>
        ) : null}

        {onScanNext ? (
          <button
            type="button"
            className="btn btn-secondary touch-btn"
            onClick={onScanNext}
          >
            <ScanLine size={16} aria-hidden="true" />
            <span>Scan next</span>
          </button>
        ) : null}

        {onDelete ? (
          confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="btn btn-danger touch-btn"
                disabled={deleting}
                onClick={() => {
                  void onDelete(product);
                  setConfirmDelete(false);
                }}
              >
                <span>{deleting ? 'Deleting…' : 'Confirm delete'}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary touch-btn"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
              >
                <span>Cancel</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-secondary touch-btn"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={16} aria-hidden="true" />
              <span>Delete</span>
            </button>
          )
        ) : null}
      </div>
    </article>
  );
}
