import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Minus,
  PackagePlus,
  Plus,
  RefreshCw,
  Share2,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarcodeScanner, type BarcodeScannerHandle } from '@/components/BarcodeScanner';
import { ProductCard } from '@/components/ProductCard';
import { ProductForm } from '@/components/ProductForm';
import { strings } from '@/i18n/strings';
import { playScanBeep, triggerScanVibration } from '@/lib/feedback';
import { calculateBillSummary, formatInr } from '@/lib/gst';
import { getProductByBarcode, lookupOpenFoodFacts } from '@/lib/productsApi';
import { sanitizeBarcode } from '@/lib/productValidation';
import { parseScannedPayload } from '@/lib/smartParser';
import { downloadBlob } from '@/lib/storage';
import type {
  CameraFacing,
  ScanHistoryItem,
  SmartAction,
  SmartResultKind,
} from '@/types/barcode';
import type { BillListItem, ExternalProductSuggestion, Product } from '@/types/product';

const STRUCTURED_QR_KINDS = new Set<SmartResultKind>([
  'wifi',
  'vcard',
  'event',
  'url',
  'email',
  'sms',
  'geo',
]);

type LookupFlowState =
  | { kind: 'idle' }
  | { kind: 'looking-up'; scan: ScanHistoryItem }
  | { kind: 'found'; scan: ScanHistoryItem; product: Product }
  | { kind: 'editing'; scan: ScanHistoryItem | null; product: Product }
  | {
      kind: 'register';
      scan: ScanHistoryItem;
      suggestion: ExternalProductSuggestion | null;
      loadingSuggestion: boolean;
    }
  | { kind: 'smart'; scan: ScanHistoryItem }
  | { kind: 'error'; scan: ScanHistoryItem; message: string };

interface ScannerViewProps {
  defaultCamera: CameraFacing;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  billItems: BillListItem[];
  onToggleSound: () => void;
  onScanRecorded: (item: ScanHistoryItem) => void;
  onAddToBill: (product: Product) => void;
  onUpdateBillQty: (productId: string, delta: number) => void;
  onClearBill: () => void;
  onProductChanged?: () => void;
}

export function ScannerView({
  defaultCamera,
  soundEnabled,
  vibrationEnabled,
  billItems,
  onToggleSound,
  onScanRecorded,
  onAddToBill,
  onUpdateBillQty,
  onClearBill,
  onProductChanged,
}: ScannerViewProps) {
  const scannerRef = useRef<BarcodeScannerHandle | null>(null);
  const lookupAbortRef = useRef<AbortController | null>(null);
  const activeScanIdRef = useRef<string | null>(null);

  const [continuous, setContinuous] = useState(false);
  const [flow, setFlow] = useState<LookupFlowState>({ kind: 'idle' });
  const [sessionScans, setSessionScans] = useState<ScanHistoryItem[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3500);
    return () => clearTimeout(t);
  }, [toastMsg]);

  useEffect(() => {
    return () => {
      lookupAbortRef.current?.abort();
    };
  }, []);

  const runBarcodeLookup = useCallback(
    async (scan: ScanHistoryItem, parsedKind: SmartResultKind) => {
      lookupAbortRef.current?.abort();
      const controller = new AbortController();
      lookupAbortRef.current = controller;
      activeScanIdRef.current = scan.id;

      setFlow({ kind: 'looking-up', scan });

      try {
        const found = await getProductByBarcode(scan.rawText);
        if (controller.signal.aborted || activeScanIdRef.current !== scan.id) return;

        if (found) {
          setFlow({ kind: 'found', scan, product: found });
          return;
        }

        // Preserve smart QR behavior for structured non-product QR payloads if not in DB
        if (STRUCTURED_QR_KINDS.has(parsedKind)) {
          setFlow({ kind: 'smart', scan });
          return;
        }

        // Pause camera while the user registers the new product
        void scannerRef.current?.stopCamera();

        setFlow({
          kind: 'register',
          scan,
          suggestion: null,
          loadingSuggestion: /^\d{8,14}$/.test(sanitizeBarcode(scan.rawText)),
        });

        // Non-blocking optional Open Food Facts prefill
        void lookupOpenFoodFacts(scan.rawText, controller.signal).then((suggestion) => {
          if (controller.signal.aborted || activeScanIdRef.current !== scan.id) return;
          setFlow((prev) =>
            prev.kind === 'register' && prev.scan.id === scan.id
              ? { ...prev, suggestion, loadingSuggestion: false }
              : prev,
          );
        });
      } catch (err) {
        if (controller.signal.aborted || activeScanIdRef.current !== scan.id) return;
        setFlow({
          kind: 'error',
          scan,
          message:
            err instanceof Error
              ? err.message
              : 'Could not reach product database. Check your connection and retry.',
        });
      }
    },
    [],
  );

  const handleDetected = useCallback(
    (decodedText: string, formatName: string) => {
      const parsed = parseScannedPayload(decodedText, formatName);
      const entry: ScanHistoryItem = {
        id: crypto.randomUUID(),
        rawText: sanitizeBarcode(decodedText) || decodedText,
        format: formatName || 'UNKNOWN',
        kind: parsed.kind,
        timestamp: new Date().toISOString(),
        pinned: false,
      };
      setSessionScans((prev) => [entry, ...prev].slice(0, 25));
      onScanRecorded(entry);
      void runBarcodeLookup(entry, parsed.kind);
    },
    [onScanRecorded, runBarcodeLookup],
  );

  const handleScanNext = useCallback(() => {
    lookupAbortRef.current?.abort();
    activeScanIdRef.current = null;
    setFlow({ kind: 'idle' });
    void scannerRef.current?.startCamera();
  }, []);

  const handleProductSaved = useCallback(
    (saved: Product, mode: 'create' | 'update') => {
      onProductChanged?.();
      if (soundEnabled) playScanBeep();
      if (vibrationEnabled) triggerScanVibration(80);

      if (continuous && mode === 'create') {
        showToast(`Saved "${saved.name}" — ready for next scan`);
        activeScanIdRef.current = null;
        setFlow({ kind: 'idle' });
        void scannerRef.current?.startCamera();
        return;
      }

      showToast(
        mode === 'create'
          ? `Registered "${saved.name}"`
          : `Updated "${saved.name}"`,
      );
      const fallbackScan: ScanHistoryItem =
        flow.kind !== 'idle' && 'scan' in flow && flow.scan
          ? flow.scan
          : {
              id: crypto.randomUUID(),
              rawText: saved.barcode,
              format: 'PRODUCT',
              kind: 'product',
              timestamp: new Date().toISOString(),
              pinned: false,
            };
      setFlow({ kind: 'found', scan: fallbackScan, product: saved });
    },
    [continuous, flow, onProductChanged, showToast, soundEnabled, vibrationEnabled],
  );

  const handleCopy = async (text: string, key = 'raw') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      setStatusNotice('Clipboard access unavailable in this browser.');
    }
  };

  const handleShareScan = async (scan: ScanHistoryItem) => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Scanned ${scan.format}`, text: scan.rawText });
        return;
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
      }
    }
    await handleCopy(scan.rawText, 'share');
    setStatusNotice('Web Share unavailable here — payload copied to clipboard.');
  };

  const handleSmartAction = (action: SmartAction) => {
    if (action.kind === 'copy' && action.copyText) {
      void handleCopy(action.copyText, action.id);
      return;
    }
    if (
      (action.kind === 'download-vcf' || action.kind === 'download-ics') &&
      action.fileContent &&
      action.filename
    ) {
      const mime =
        action.kind === 'download-vcf'
          ? 'text/vcard;charset=utf-8'
          : 'text/calendar;charset=utf-8';
      downloadBlob(action.filename, new Blob([action.fileContent], { type: mime }));
    }
  };

  const billSummary = useMemo(() => calculateBillSummary(billItems), [billItems]);

  const getBillQty = (productId: string) =>
    billItems.find((item) => item.product.id === productId)?.quantity ?? 0;

  return (
    <div className="space-y-4">
      {toastMsg ? (
        <div role="status" aria-live="polite" className="toast-banner">
          <Check size={16} aria-hidden="true" />
          <span>{toastMsg}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <BarcodeScanner
            ref={scannerRef}
            defaultCamera={defaultCamera}
            soundEnabled={soundEnabled}
            vibrationEnabled={vibrationEnabled}
            continuous={continuous}
            onToggleContinuous={() => setContinuous((v) => !v)}
            onToggleSound={onToggleSound}
            onDetected={handleDetected}
          />
        </div>

        <section className="space-y-4 lg:col-span-6" aria-live="polite">
          {flow.kind === 'idle' ? (
            <div className="card space-y-2 py-8 text-center">
              <h3 className="section-title">Product Lookup & Quick Register</h3>
              <p className="muted-text text-sm">
                Scan any barcode or enter one manually. Existing products appear immediately;
                unknown codes open quick registration.
              </p>
            </div>
          ) : null}

          {flow.kind === 'looking-up' ? (
            <div className="card flex items-center gap-3 py-8 justify-center">
              <Loader2 size={20} className="spin-icon" aria-hidden="true" />
              <div>
                <div className="font-semibold text-sm">Looking up barcode…</div>
                <div className="muted-text font-mono text-xs">{flow.scan.rawText}</div>
              </div>
            </div>
          ) : null}

          {flow.kind === 'found' ? (
            <div className="card space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="badge badge-success">Product found in inventory</span>
                <span className="badge">{flow.scan.format}</span>
              </div>
              <ProductCard
                product={flow.product}
                billQuantity={getBillQty(flow.product.id)}
                onAddToBill={(p) => {
                  onAddToBill(p);
                  showToast(`Added "${p.name}" to bill/list`);
                }}
                onEdit={(p) => {
                  void scannerRef.current?.stopCamera();
                  setFlow({ kind: 'editing', scan: flow.scan, product: p });
                }}
                onScanNext={handleScanNext}
              />
            </div>
          ) : null}

          {flow.kind === 'editing' ? (
            <ProductForm
              key={`edit-${flow.product.id}`}
              existingProduct={flow.product}
              barcodeLocked={false}
              onSaved={(saved) => handleProductSaved(saved, 'update')}
              onOpenExisting={(existing) =>
                setFlow({ kind: 'found', scan: flow.scan ?? {
                  id: crypto.randomUUID(),
                  rawText: existing.barcode,
                  format: 'PRODUCT',
                  kind: 'product',
                  timestamp: new Date().toISOString(),
                  pinned: false,
                }, product: existing })
              }
              onCancel={() =>
                flow.scan
                  ? setFlow({ kind: 'found', scan: flow.scan, product: flow.product })
                  : setFlow({ kind: 'idle' })
              }
            />
          ) : null}

          {flow.kind === 'register' ? (
            <ProductForm
              key={`register-${flow.scan.id}`}
              initialBarcode={flow.scan.rawText}
              barcodeLocked={true}
              externalSuggestion={flow.suggestion}
              loadingSuggestion={flow.loadingSuggestion}
              onSaved={(saved) => handleProductSaved(saved, 'create')}
              onOpenExisting={(existing) =>
                setFlow({ kind: 'found', scan: flow.scan, product: existing })
              }
              onCancel={handleScanNext}
            />
          ) : null}

          {flow.kind === 'error' ? (
            <div className="card space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="section-title">Lookup Failed</h3>
                <span className="badge font-mono">{flow.scan.rawText}</span>
              </div>
              <div role="alert" className="alert alert-error">
                {flow.message}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-primary touch-btn"
                  onClick={() => void runBarcodeLookup(flow.scan, flow.scan.kind)}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>Retry lookup</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary touch-btn"
                  onClick={handleScanNext}
                >
                  <span>Scan next</span>
                </button>
              </div>
            </div>
          ) : null}

          {flow.kind === 'smart' ? (() => {
            const parsed = parseScannedPayload(flow.scan.rawText, flow.scan.format);
            return (
              <div className="card space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="section-title">Decoded Result</h3>
                  <span className="badge badge-accent">{flow.scan.format}</span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="badge">{parsed.title}</span>
                    <span className="muted-text">
                      {new Date(flow.scan.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <pre className="raw-payload">{flow.scan.rawText}</pre>
                </div>

                {statusNotice ? (
                  <div role="status" className="alert alert-info text-xs">
                    {statusNotice}
                  </div>
                ) : null}

                {parsed.fields.length > 0 ? (
                  <dl className="parsed-fields">
                    {parsed.fields.map((field, idx) => {
                      const secretKey = `${flow.scan.id}-${idx}`;
                      const revealed = Boolean(revealedSecrets[secretKey]);
                      return (
                        <div key={secretKey} className="parsed-field-row">
                          <dt>{field.label}</dt>
                          <dd className="flex items-center gap-1.5">
                            <span className="break-all">
                              {field.sensitive && !revealed ? '••••••••' : field.value}
                            </span>
                            {field.sensitive ? (
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label={revealed ? 'Hide password' : 'Show password'}
                                onClick={() =>
                                  setRevealedSecrets((p) => ({
                                    ...p,
                                    [secretKey]: !p[secretKey],
                                  }))
                                }
                              >
                                {revealed ? <EyeOff size={14} /> : <Eye size={14} />}
                              </button>
                            ) : null}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm touch-btn"
                    onClick={() => {
                      void scannerRef.current?.stopCamera();
                      setFlow({
                        kind: 'register',
                        scan: flow.scan,
                        suggestion: null,
                        loadingSuggestion: false,
                      });
                    }}
                  >
                    <PackagePlus size={14} aria-hidden="true" />
                    <span>Register as product</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleCopy(flow.scan.rawText, 'raw')}
                  >
                    {copiedKey === 'raw' ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedKey === 'raw' ? strings.common.copied : strings.common.copy}</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleShareScan(flow.scan)}
                  >
                    <Share2 size={14} />
                    <span>{strings.common.share}</span>
                  </button>

                  {parsed.actions.map((action) =>
                    action.kind === 'link' && action.href ? (
                      <a
                        key={action.id}
                        href={action.href}
                        target={action.href.startsWith('http') ? '_blank' : undefined}
                        rel={action.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                        className="btn btn-secondary btn-sm"
                      >
                        <ExternalLink size={14} aria-hidden="true" />
                        <span>{action.label}</span>
                      </a>
                    ) : (
                      <button
                        key={action.id}
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleSmartAction(action)}
                      >
                        {action.kind === 'copy' ? (
                          copiedKey === action.id ? (
                            <Check size={14} />
                          ) : (
                            <Copy size={14} />
                          )
                        ) : (
                          <Download size={14} />
                        )}
                        <span>
                          {copiedKey === action.id ? strings.common.copied : action.label}
                        </span>
                      </button>
                    ),
                  )}
                </div>
              </div>
            );
          })() : null}

          {/* Quick Bill / Scan List */}
          {billItems.length > 0 ? (
            <div className="card space-y-3" aria-label="Current bill list">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShoppingBag size={16} aria-hidden="true" />
                  <h3 className="section-title text-sm">
                    Bill / List ({billSummary.itemCount} items)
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
                {billItems.map(({ product, quantity }) => (
                  <li key={product.id} className="bill-list-row">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-sm">{product.name}</div>
                      <div className="muted-text text-xs font-mono">{product.barcode}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Decrease quantity of ${product.name}`}
                        onClick={() => onUpdateBillQty(product.id, -1)}
                      >
                        <Minus size={14} />
                      </button>
                      <span className="w-7 text-center font-semibold text-sm">{quantity}</span>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Increase quantity of ${product.name}`}
                        onClick={() => onUpdateBillQty(product.id, 1)}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="gst-mini-grid">
                <div>
                  <span className="muted-text text-xs">Taxable</span>
                  <div className="font-semibold text-sm">
                    {formatInr(billSummary.taxableTotal)}
                  </div>
                </div>
                <div>
                  <span className="muted-text text-xs">GST</span>
                  <div className="font-semibold text-sm">{formatInr(billSummary.gstTotal)}</div>
                </div>
                <div>
                  <span className="muted-text text-xs">Grand Total</span>
                  <div className="font-semibold text-sm">
                    {formatInr(billSummary.grandTotal)}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {sessionScans.length > 0 ? (
            <div className="card space-y-3">
              <h3 className="section-title text-sm">{strings.scanner.recentSessionScans}</h3>
              <ul className="space-y-2 max-h-56 overflow-y-auto">
                {sessionScans.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`session-log-item ${
                        'scan' in flow && flow.scan?.id === item.id ? 'session-log-active' : ''
                      }`}
                      onClick={() => void runBarcodeLookup(item, item.kind)}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="badge">{item.format}</span>
                        <span className="muted-text">
                          {new Date(item.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="truncate text-left text-xs font-medium">{item.rawText}</p>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
