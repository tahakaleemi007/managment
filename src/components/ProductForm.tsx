import JsBarcode from 'jsbarcode';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Lock,
  Printer,
  Save,
  ScanLine,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { BarcodeScanModal } from '@/components/BarcodeScanModal';
import { navigateSpa } from '@/config/siteInfo';
import {
  generateUniqueStoreEan13,
  getBarcodeCheckDigitWarning,
  printBarcodeLabel,
} from '@/lib/barcodeFieldHelpers';
import { calculateGstBreakdown, formatInr } from '@/lib/gst';
import {
  createProduct,
  DuplicateBarcodeError,
  getProductByBarcode,
  updateProduct,
  uploadProductImage,
} from '@/lib/productsApi';
import {
  createEmptyDraft,
  draftFromProduct,
  resolveDraftGstPercent,
  sanitizeBarcode,
  validateProductDraft,
} from '@/lib/productValidation';
import {
  GST_SLABS,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  type ExternalProductSuggestion,
  type Product,
  type ProductFormDraft,
  type ProductFormErrors,
  type ProductUnit,
} from '@/types/product';

interface ProductFormProps {
  /** Initial barcode when opening from a scan or manual entry */
  initialBarcode?: string;
  /** Existing product when editing */
  existingProduct?: Product | null;
  /** Lock barcode field when opened directly from a scan */
  barcodeLocked?: boolean;
  /** Optional non-blocking Open Food Facts suggestion */
  externalSuggestion?: ExternalProductSuggestion | null;
  /** True while optional external lookup is running in background */
  loadingSuggestion?: boolean;
  /** Called after saving successfully */
  onSaved: (product: Product, mode: 'create' | 'update') => void;
  /** Called when duplicate barcode is hit and user clicks "Open existing product" */
  onOpenExisting?: (product: Product) => void;
  /** Called when user cancels */
  onCancel?: () => void;
  /** Optional parent product options for grouping variants */
  parentOptions?: Array<{ id: string; name: string }>;
  /** Optional actor context for price edit audit logs */
  actor?: { name: string; role: 'admin' | 'staff' };
}

/**
 * Mobile-first product registration & edit form.
 * Only Product Name, Price, and GST % (plus barcode) are mandatory;
 * all extra inventory fields live under a collapsed "More details" section.
 */
export function ProductForm({
  initialBarcode = '',
  existingProduct = null,
  barcodeLocked = false,
  externalSuggestion = null,
  loadingSuggestion = false,
  onSaved,
  onOpenExisting,
  onCancel,
  parentOptions = [],
  actor,
}: ProductFormProps) {
  const isEditing = Boolean(existingProduct);
  const nameInputId = useId();
  const barcodeInputId = useId();
  const priceInputId = useId();
  const gstInputId = useId();
  const customGstInputId = useId();

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const previewSvgRef = useRef<SVGSVGElement | null>(null);

  const [draft, setDraft] = useState<ProductFormDraft>(() =>
    existingProduct ? draftFromProduct(existingProduct) : createEmptyDraft(initialBarcode),
  );
  const [dirtyFields, setDirtyFields] = useState<Record<string, boolean>>({});
  const [showMore, setShowMore] = useState(() =>
    Boolean(
      existingProduct &&
        (existingProduct.category ||
          existingProduct.brand ||
          existingProduct.variant ||
          existingProduct.sku ||
          existingProduct.hsn_code ||
          existingProduct.cost_price !== null ||
          existingProduct.stock_quantity !== null ||
          existingProduct.unit ||
          existingProduct.description ||
          existingProduct.image_url),
    ),
  );
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [duplicateProduct, setDuplicateProduct] = useState<Product | null>(null);
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [generatingBarcode, setGeneratingBarcode] = useState(false);
  const [generatedPreviewCode, setGeneratedPreviewCode] = useState<string | null>(null);
  const [barcodeActionError, setBarcodeActionError] = useState<string | null>(null);
  const [liveDuplicate, setLiveDuplicate] = useState<{
    barcode: string;
    product: Product;
  } | null>(null);

  const { effectiveDraft, appliedSuggestion } = useMemo(() => {
    if (!externalSuggestion || isEditing) {
      return { effectiveDraft: draft, appliedSuggestion: false };
    }
    const next = { ...draft };
    let applied = false;
    if (!dirtyFields.name && !draft.name.trim() && externalSuggestion.name) {
      next.name = externalSuggestion.name;
      applied = true;
    }
    if (!dirtyFields.brand && !draft.brand.trim() && externalSuggestion.brand) {
      next.brand = externalSuggestion.brand;
      applied = true;
    }
    if (
      !dirtyFields.categorySelect &&
      !dirtyFields.customCategory &&
      !draft.categorySelect &&
      externalSuggestion.category
    ) {
      const lower = externalSuggestion.category.toLowerCase();
      if (lower.includes('food') || lower.includes('beverage') || lower.includes('snack')) {
        next.categorySelect = 'Grocery';
      } else {
        next.categorySelect = 'custom';
        next.customCategory = externalSuggestion.category;
      }
      applied = true;
    }
    if (!dirtyFields.imageUrl && !draft.imageUrl && externalSuggestion.imageUrl) {
      next.imageUrl = externalSuggestion.imageUrl;
      applied = true;
    }
    return { effectiveDraft: next, appliedSuggestion: applied };
  }, [dirtyFields, draft, externalSuggestion, isEditing]);

  const cleanBarcode = sanitizeBarcode(effectiveDraft.barcode);
  const activeLiveDuplicate =
    !barcodeLocked &&
    cleanBarcode &&
    liveDuplicate &&
    liveDuplicate.barcode === cleanBarcode &&
    liveDuplicate.product.id !== existingProduct?.id
      ? liveDuplicate.product
      : null;

  const checkDigitWarning = useMemo(
    () => getBarcodeCheckDigitWarning(effectiveDraft.barcode),
    [effectiveDraft.barcode],
  );

  useEffect(() => {
    if (barcodeLocked || !cleanBarcode) return;
    if (existingProduct && existingProduct.barcode === cleanBarcode) return;

    let active = true;
    const timer = setTimeout(() => {
      void getProductByBarcode(cleanBarcode)
        .then((found) => {
          if (!active) return;
          setLiveDuplicate(found && found.id !== existingProduct?.id ? { barcode: cleanBarcode, product: found } : null);
        })
        .catch(() => {
          // Non-blocking background check: ignore network/offline errors while typing
        });
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [barcodeLocked, cleanBarcode, existingProduct]);

  const showGeneratedPreview = Boolean(
    generatedPreviewCode && cleanBarcode === generatedPreviewCode,
  );

  useEffect(() => {
    if (!showGeneratedPreview || !generatedPreviewCode || !previewSvgRef.current) return;
    try {
      JsBarcode(previewSvgRef.current, generatedPreviewCode, {
        format: 'EAN13',
        lineColor: '#0f172a',
        background: '#ffffff',
        width: 1.8,
        height: 48,
        margin: 6,
        displayValue: true,
        fontSize: 13,
      });
    } catch {
      // Ignore preview render failure in headless environments
    }
  }, [generatedPreviewCode, showGeneratedPreview]);

  const validation = useMemo(() => validateProductDraft(effectiveDraft), [effectiveDraft]);

  const visibleErrors: ProductFormErrors = useMemo(() => {
    const e = validation.errors;
    return {
      barcode: activeLiveDuplicate
        ? 'This barcode is already registered'
        : submitted || touched.barcode
          ? e.barcode
          : undefined,
      name: submitted || touched.name ? e.name : undefined,
      price: submitted || touched.price ? e.price : undefined,
      gstPercent: submitted || touched.gstPercent ? e.gstPercent : undefined,
    };
  }, [activeLiveDuplicate, submitted, touched, validation.errors]);

  const livePreview = useMemo(() => {
    const priceNum = Number(effectiveDraft.price);
    const gstRes = resolveDraftGstPercent(effectiveDraft);
    const validPrice = Number.isFinite(priceNum) && priceNum > 0 ? priceNum : 0;
    const validGst = gstRes.value ?? 0;
    return calculateGstBreakdown(validPrice, validGst, effectiveDraft.priceIncludesGst);
  }, [effectiveDraft]);

  const updateField = <K extends keyof ProductFormDraft>(key: K, value: ProductFormDraft[K]) => {
    setDirtyFields((p) => ({ ...p, [key]: true }));
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSubmitError(null);
    setDuplicateProduct(null);
    if (key === 'barcode') {
      setBarcodeActionError(null);
    }
  };

  const handleModalScanned = (scannedCode: string) => {
    setScanModalOpen(false);
    updateField('barcode', scannedCode);
    setTouched((p) => ({ ...p, barcode: false }));
    setTimeout(() => {
      nameInputRef.current?.focus();
    }, 0);
  };

  const handleGenerateBarcode = async () => {
    setBarcodeActionError(null);
    setGeneratingBarcode(true);
    try {
      const code = await generateUniqueStoreEan13(async (candidate) => {
        const existing = await getProductByBarcode(candidate);
        return Boolean(existing && existing.id !== existingProduct?.id);
      });
      setGeneratedPreviewCode(code);
      updateField('barcode', code);
      setTouched((p) => ({ ...p, barcode: false }));
      setLiveDuplicate(null);
    } catch (err) {
      setBarcodeActionError(
        err instanceof Error ? err.message : 'Could not generate a unique barcode.',
      );
    } finally {
      setGeneratingBarcode(false);
    }
  };

  const handleImageFile = async (file: File) => {
    setImageUploadError(null);
    setUploadingImage(true);
    try {
      const publicUrl = await uploadProductImage(file, effectiveDraft.barcode || 'product');
      updateField('imageUrl', publicUrl);
    } catch (err) {
      setImageUploadError(err instanceof Error ? err.message : 'Could not upload image.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setSubmitError(null);
    setDuplicateProduct(null);

    const check = validateProductDraft(effectiveDraft);
    if (!check.valid || !check.payload || activeLiveDuplicate) {
      return;
    }

    setSaving(true);
    try {
      if (existingProduct) {
        const updated = await updateProduct(existingProduct.id, check.payload, actor);
        onSaved(updated, 'update');
      } else {
        const created = await createProduct(check.payload);
        onSaved(created, 'create');
      }
    } catch (err) {
      if (err instanceof DuplicateBarcodeError) {
        setSubmitError(err.message);
        setDuplicateProduct(err.existingProduct);
      } else {
        setSubmitError(err instanceof Error ? err.message : 'Failed to save product.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="card space-y-4" onSubmit={(e) => void handleSubmit(e)} noValidate>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="section-title">
            {isEditing ? 'Edit Product' : 'Register Product'}
          </h3>
          <p className="muted-text text-xs">
            Only Name, Price, and GST % are required. Everything else is optional.
          </p>
        </div>

        {loadingSuggestion ? (
          <span className="badge">Looking up product info…</span>
        ) : appliedSuggestion ? (
          <span className="badge badge-accent">
            <Sparkles size={12} aria-hidden="true" className="mr-1" />
            Prefilled from Open Food Facts
          </span>
        ) : null}
      </div>

      {/* Barcode */}
      <div className="field-group">
        <label htmlFor={barcodeInputId} className="field-label flex items-center gap-1.5">
          <span>Barcode *</span>
          {barcodeLocked ? (
            <span className="badge text-xs">
              <Lock size={11} aria-hidden="true" className="mr-1" />
              Scanned & locked
            </span>
          ) : null}
        </label>

        <div className="barcode-field-wrap">
          <input
            id={barcodeInputId}
            type="text"
            className={`input font-mono touch-input ${!barcodeLocked ? 'barcode-input-with-actions' : 'input-locked'} ${visibleErrors.barcode ? 'input-error' : ''}`}
            value={effectiveDraft.barcode}
            readOnly={barcodeLocked}
            aria-readonly={barcodeLocked}
            placeholder="Scan, generate, or type barcode"
            onChange={(e) => updateField('barcode', e.target.value)}
            onBlur={() => setTouched((p) => ({ ...p, barcode: true }))}
          />

          {!barcodeLocked ? (
            <div className="barcode-field-actions">
              <button
                type="button"
                className="btn btn-secondary barcode-inline-btn"
                title="Scan barcode with camera"
                aria-label="Scan barcode"
                onClick={() => {
                  setBarcodeActionError(null);
                  setScanModalOpen(true);
                }}
              >
                <ScanLine size={16} aria-hidden="true" />
                <span className="sm:hidden">Scan</span>
              </button>

              <button
                type="button"
                className="btn btn-secondary barcode-inline-btn"
                title="Generate unique EAN-13 barcode"
                aria-label="Generate barcode"
                disabled={generatingBarcode}
                onClick={() => void handleGenerateBarcode()}
              >
                <Sparkles size={16} aria-hidden="true" />
                <span className="sm:hidden">
                  {generatingBarcode ? 'Generating…' : 'Generate'}
                </span>
              </button>
            </div>
          ) : null}
        </div>

        {visibleErrors.barcode ? (
          <div role="alert" className="space-y-1.5">
            <p className="field-error">{visibleErrors.barcode}</p>
            {activeLiveDuplicate && onOpenExisting ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onOpenExisting(activeLiveDuplicate)}
              >
                Open existing product ({activeLiveDuplicate.name})
              </button>
            ) : null}
          </div>
        ) : null}

        {!visibleErrors.barcode && checkDigitWarning ? (
          <p role="note" className="field-warning flex items-center gap-1.5">
            <AlertTriangle size={13} aria-hidden="true" className="shrink-0" />
            <span>{checkDigitWarning}</span>
          </p>
        ) : null}

        {barcodeActionError ? (
          <p role="alert" className="field-error">
            {barcodeActionError}
          </p>
        ) : null}

        {showGeneratedPreview && generatedPreviewCode ? (
          <div className="barcode-preview-box">
            <div className="barcode-preview-svg-wrap">
              <svg
                ref={previewSvgRef}
                aria-label={`Generated barcode preview ${generatedPreviewCode}`}
              />
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm touch-btn shrink-0"
              onClick={() =>
                printBarcodeLabel({
                  barcode: generatedPreviewCode,
                  productName: effectiveDraft.name,
                  priceLabel:
                    livePreview.totalPrice > 0 ? formatInr(livePreview.totalPrice) : '',
                })
              }
            >
              <Printer size={14} aria-hidden="true" />
              <span>Print label</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Product Name */}
      <div className="field-group">
        <label htmlFor={nameInputId} className="field-label">
          Product Name *
        </label>
        <input
          ref={nameInputRef}
          id={nameInputId}
          type="text"
          className={`input touch-input ${visibleErrors.name ? 'input-error' : ''}`}
          value={effectiveDraft.name}
          maxLength={100}
          autoFocus={!isEditing}
          placeholder="e.g., Cotton Crew T-Shirt / Tata Salt 1kg"
          onChange={(e) => updateField('name', e.target.value)}
          onBlur={() => setTouched((p) => ({ ...p, name: true }))}
        />
        {visibleErrors.name ? (
          <p role="alert" className="field-error">
            {visibleErrors.name}
          </p>
        ) : null}
      </div>

      {/* Price + GST */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="field-group">
          <label htmlFor={priceInputId} className="field-label">
            Price (₹) *
          </label>
          <input
            id={priceInputId}
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            className={`input touch-input ${visibleErrors.price ? 'input-error' : ''}`}
            value={effectiveDraft.price}
            placeholder="0.00"
            onChange={(e) => updateField('price', e.target.value)}
            onBlur={() => setTouched((p) => ({ ...p, price: true }))}
          />
          {visibleErrors.price ? (
            <p role="alert" className="field-error">
              {visibleErrors.price}
            </p>
          ) : null}
        </div>

        <div className="field-group">
          <label htmlFor={gstInputId} className="field-label">
            GST % *
          </label>
          <select
            id={gstInputId}
            className={`input touch-input ${visibleErrors.gstPercent ? 'input-error' : ''}`}
            value={effectiveDraft.gstPreset}
            onChange={(e) => updateField('gstPreset', e.target.value)}
            onBlur={() => setTouched((p) => ({ ...p, gstPercent: true }))}
          >
            {GST_SLABS.map((slab) => (
              <option key={slab} value={String(slab)}>
                {slab}% GST
              </option>
            ))}
            <option value="custom">Custom GST %</option>
          </select>

          {effectiveDraft.gstPreset === 'custom' ? (
            <input
              id={customGstInputId}
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              max="100"
              aria-label="Custom GST percentage"
              className={`input touch-input ${visibleErrors.gstPercent ? 'input-error' : ''}`}
              value={effectiveDraft.customGst}
              placeholder="Enter custom GST %"
              onChange={(e) => updateField('customGst', e.target.value)}
              onBlur={() => setTouched((p) => ({ ...p, gstPercent: true }))}
            />
          ) : null}

          {visibleErrors.gstPercent ? (
            <p role="alert" className="field-error">
              {visibleErrors.gstPercent}
            </p>
          ) : null}
        </div>
      </div>

      {/* GST-inclusive vs exclusive toggle + Live preview */}
      <div className="gst-preview-box space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold">
            {effectiveDraft.priceIncludesGst
              ? 'Entered price is GST-inclusive (MRP)'
              : 'Entered price is GST-exclusive (GST added on top)'}
          </span>
          <div className="segmented" role="group" aria-label="Price GST mode">
            <button
              type="button"
              className={effectiveDraft.priceIncludesGst ? 'segmented-btn active' : 'segmented-btn'}
              onClick={() => updateField('priceIncludesGst', true)}
            >
              Incl. GST
            </button>
            <button
              type="button"
              className={!effectiveDraft.priceIncludesGst ? 'segmented-btn active' : 'segmented-btn'}
              onClick={() => updateField('priceIncludesGst', false)}
            >
              Excl. GST
            </button>
          </div>
        </div>

        <div className="gst-mini-grid">
          <div>
            <span className="muted-text text-xs">Base price</span>
            <div className="font-semibold text-sm">{formatInr(livePreview.basePrice)}</div>
          </div>
          <div>
            <span className="muted-text text-xs">GST amount ({livePreview.gstPercent}%)</span>
            <div className="font-semibold text-sm">{formatInr(livePreview.gstAmount)}</div>
          </div>
          <div>
            <span className="muted-text text-xs">Price incl. GST</span>
            <div className="font-semibold text-sm">{formatInr(livePreview.totalPrice)}</div>
          </div>
        </div>
      </div>

      {/* Optional More Details */}
      <div className="divider" />

      <button
        type="button"
        className="btn btn-secondary w-full justify-between touch-btn"
        aria-expanded={showMore}
        onClick={() => setShowMore((v) => !v)}
      >
        <span>More details (optional)</span>
        {showMore ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {showMore ? (
        <div className="space-y-3 rounded-md border border-subtle p-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="field-group">
              <span>Category</span>
              <select
                className="input touch-input"
                value={effectiveDraft.categorySelect}
                onChange={(e) => updateField('categorySelect', e.target.value)}
              >
                <option value="">Select category</option>
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value="custom">Custom category…</option>
              </select>
              {effectiveDraft.categorySelect === 'custom' ? (
                <input
                  type="text"
                  className="input touch-input"
                  maxLength={60}
                  placeholder="Enter custom category"
                  value={effectiveDraft.customCategory}
                  onChange={(e) => updateField('customCategory', e.target.value)}
                />
              ) : null}
            </label>

            <label className="field-group">
              <span>Brand</span>
              <input
                type="text"
                className="input touch-input"
                maxLength={80}
                placeholder="e.g., Nike, Amul"
                value={effectiveDraft.brand}
                onChange={(e) => updateField('brand', e.target.value)}
              />
            </label>

            <label className="field-group">
              <span>Size / Color / Variant</span>
              <input
                type="text"
                className="input touch-input"
                maxLength={80}
                placeholder="e.g., L / Navy Blue"
                value={effectiveDraft.variant}
                onChange={(e) => updateField('variant', e.target.value)}
              />
            </label>

            <label className="field-group">
              <span>SKU / Internal code</span>
              <input
                type="text"
                className="input touch-input font-mono"
                maxLength={64}
                placeholder="e.g., SHIRT-NVY-L"
                value={effectiveDraft.sku}
                onChange={(e) => updateField('sku', e.target.value)}
              />
            </label>

            <label className="field-group">
              <span>HSN code</span>
              <input
                type="text"
                className="input touch-input font-mono"
                maxLength={20}
                placeholder="e.g., 6109"
                value={effectiveDraft.hsnCode}
                onChange={(e) => updateField('hsnCode', e.target.value)}
              />
            </label>

            <label className="field-group">
              <span>Cost price (₹)</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                className="input touch-input"
                placeholder="Optional"
                value={effectiveDraft.costPrice}
                onChange={(e) => updateField('costPrice', e.target.value)}
              />
            </label>

            <label className="field-group">
              <span>Stock quantity</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.001"
                min="0"
                className="input touch-input"
                placeholder="Optional"
                value={effectiveDraft.stockQuantity}
                onChange={(e) => updateField('stockQuantity', e.target.value)}
              />
            </label>

            <label className="field-group">
              <span>Unit</span>
              <select
                className="input touch-input"
                value={effectiveDraft.unit}
                onChange={(e) => updateField('unit', e.target.value as '' | ProductUnit)}
              >
                <option value="">Default (pcs)</option>
                {PRODUCT_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-group">
              <span>Low-stock alert threshold</span>
              <input
                type="number"
                inputMode="decimal"
                step="1"
                min="0"
                className="input touch-input"
                placeholder="5"
                value={effectiveDraft.lowStockThreshold ?? '5'}
                onChange={(e) => updateField('lowStockThreshold', e.target.value)}
              />
            </label>

            {parentOptions.length > 0 ? (
              <label className="field-group">
                <span>Parent product (group variant)</span>
                <select
                  className="input touch-input"
                  value={effectiveDraft.parentProductId ?? ''}
                  onChange={(e) => updateField('parentProductId', e.target.value)}
                >
                  <option value="">Standalone product</option>
                  {parentOptions
                    .filter((opt) => opt.id !== existingProduct?.id)
                    .map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                </select>
              </label>
            ) : null}
          </div>

          <label className="field-group">
            <span>Description / notes</span>
            <textarea
              className="input"
              rows={2}
              maxLength={1000}
              placeholder="Optional notes, rack/shelf location, fabric, etc."
              value={effectiveDraft.description}
              onChange={(e) => updateField('description', e.target.value)}
            />
          </label>

          <div className="space-y-2">
            <span className="field-label">Product image</span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImageFile(f);
                  e.target.value = '';
                }}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImageFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm touch-btn"
                disabled={uploadingImage}
                onClick={() => uploadInputRef.current?.click()}
              >
                <Upload size={14} aria-hidden="true" />
                <span>{uploadingImage ? 'Uploading…' : 'Upload photo'}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm touch-btn"
                disabled={uploadingImage}
                onClick={() => cameraInputRef.current?.click()}
              >
                <Camera size={14} aria-hidden="true" />
                <span>Take photo</span>
              </button>
              {effectiveDraft.imageUrl ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm touch-btn"
                  onClick={() => updateField('imageUrl', '')}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>Remove</span>
                </button>
              ) : null}
            </div>
            {effectiveDraft.imageUrl ? (
              <img
                src={effectiveDraft.imageUrl}
                alt="Product preview"
                width={56}
                height={56}
                loading="lazy"
                className="product-thumb"
              />
            ) : null}
            {imageUploadError ? (
              <p role="alert" className="field-error">
                {imageUploadError}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {submitError ? (
        <div role="alert" className="alert alert-error space-y-2">
          <p className="m-0">{submitError}</p>
          {duplicateProduct && onOpenExisting ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onOpenExisting(duplicateProduct)}
            >
              Open existing product ({duplicateProduct.name})
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="submit"
          className="btn btn-primary touch-btn flex-1"
          disabled={saving || uploadingImage}
        >
          <Save size={16} aria-hidden="true" />
          <span>
            {saving ? 'Saving…' : isEditing ? 'Update Product' : 'Save Product'}
          </span>
        </button>

        {onCancel ? (
          <button
            type="button"
            className="btn btn-secondary touch-btn"
            disabled={saving}
            onClick={onCancel}
          >
            Cancel
          </button>
        ) : null}
      </div>

      <p className="muted-text text-xs">
        Product entries follow store{' '}
        <a
          href="/privacy"
          className="underline"
          onClick={(e) => {
            e.preventDefault();
            navigateSpa('/privacy');
          }}
        >
          Privacy Policy
        </a>{' '}
        and{' '}
        <a
          href="/terms"
          className="underline"
          onClick={(e) => {
            e.preventDefault();
            navigateSpa('/terms');
          }}
        >
          Terms &amp; Conditions
        </a>
        .
      </p>

      {scanModalOpen ? (
        <BarcodeScanModal
          onScanned={handleModalScanned}
          onClose={() => setScanModalOpen(false)}
        />
      ) : null}
    </form>
  );
}
