import JSZip from 'jszip';
import {
  BookmarkPlus,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Layers,
  QrCode,
  ScanLine,
  Share2,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { siteInfo } from '@/config/siteInfo';
import { strings } from '@/i18n/strings';
import { BARCODE_DEFAULT_SAMPLES, validate1DBarcode } from '@/lib/checkDigits';
import {
  canvasToPngBlob,
  exportCodeFile,
  renderCodeToCanvas,
  renderCodeToSvgString,
} from '@/lib/codeRenderer';
import { buildQrPayload, getDefaultQrFields, type QrFieldsState } from '@/lib/qrPayloads';
import { downloadBlob } from '@/lib/storage';
import type {
  Barcode1DType,
  BarcodeStyleOptions,
  ExportFormat,
  GeneratedHistoryItem,
  QrErrorCorrection,
  QrTemplateType,
} from '@/types/barcode';

const QR_TEMPLATES: Array<{ id: QrTemplateType; label: string }> = [
  { id: 'text', label: 'Text' },
  { id: 'url', label: 'URL' },
  { id: 'wifi', label: 'WiFi' },
  { id: 'email', label: 'Email' },
  { id: 'phone', label: 'Phone' },
  { id: 'sms', label: 'SMS' },
  { id: 'vcard', label: 'vCard' },
  { id: 'event', label: 'Calendar' },
  { id: 'geo', label: 'Geo / Map' },
  { id: 'upi', label: 'UPI Pay' },
];

const BARCODE_TYPES: Array<{ id: Barcode1DType; label: string; hint: string }> = [
  { id: 'CODE128', label: 'Code 128', hint: 'Printable ASCII' },
  { id: 'CODE39', label: 'Code 39', hint: 'A-Z, 0-9, -.$/+%' },
  { id: 'EAN13', label: 'EAN-13', hint: '12 or 13 digits' },
  { id: 'EAN8', label: 'EAN-8', hint: '7 or 8 digits' },
  { id: 'UPC', label: 'UPC-A', hint: '11 or 12 digits' },
  { id: 'ITF14', label: 'ITF-14', hint: '13 or 14 digits' },
  { id: 'codabar', label: 'Codabar', hint: '0-9, -$:/.+, A-D' },
];

interface GeneratorViewProps {
  defaultExportFormat: ExportFormat;
  regenerateSeed: GeneratedHistoryItem | null;
  onSaveGenerated: (item: GeneratedHistoryItem) => void;
}

export function GeneratorView({
  defaultExportFormat,
  regenerateSeed,
  onSaveGenerated,
}: GeneratorViewProps) {
  const [subTab, setSubTab] = useState<'qr' | '1d' | 'bulk'>(() =>
    regenerateSeed?.mode === '1d' ? '1d' : 'qr',
  );
  const [qrType, setQrType] = useState<QrTemplateType>(() =>
    regenerateSeed && regenerateSeed.mode !== '1d' ? 'text' : 'url',
  );
  const [qrFields, setQrFields] = useState<QrFieldsState>(() =>
    regenerateSeed && regenerateSeed.mode !== '1d'
      ? { text: regenerateSeed.payload }
      : getDefaultQrFields('url'),
  );
  const [barcodeType, setBarcodeType] = useState<Barcode1DType>(() =>
    regenerateSeed?.mode === '1d'
      ? ((regenerateSeed.subtype as Barcode1DType) || 'CODE128')
      : 'CODE128',
  );
  const [barcodeValue, setBarcodeValue] = useState<string>(() =>
    regenerateSeed?.mode === '1d'
      ? regenerateSeed.payload
      : BARCODE_DEFAULT_SAMPLES.CODE128,
  );

  const [style, setStyle] = useState<BarcodeStyleOptions>(() =>
    regenerateSeed
      ? { ...regenerateSeed.style, logoDataUrl: null }
      : {
          fgColor: '#0f172a',
          bgColor: '#ffffff',
          size: 280,
          margin: 2,
          ecc: 'M',
          displayValue: true,
          logoDataUrl: null,
        },
  );

  const [bulkText, setBulkText] = useState(
    `${siteInfo.siteUrl},Store App\nBARCODE-001,Box A\nBARCODE-002,Box B`,
  );
  const [bulkFormat, setBulkFormat] = useState<'qr' | Barcode1DType>('qr');
  const [bulkExportKind, setBulkExportKind] = useState<'png' | 'svg'>('png');
  const [bulkBusy, setBulkBusy] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [copiedImg, setCopiedImg] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const activeValidation = useMemo(() => {
    if (subTab === '1d') {
      const res = validate1DBarcode(barcodeType, barcodeValue);
      return {
        valid: res.valid,
        payload: res.normalized,
        error: res.error,
        checkDigit: res.checkDigit,
        label: res.normalized || barcodeType,
        subtype: barcodeType,
        mode: '1d' as const,
      };
    }
    const qrRes = buildQrPayload(qrType, qrFields);
    return {
      valid: !qrRes.error && Boolean(qrRes.payload),
      payload: qrRes.payload,
      error: qrRes.error,
      checkDigit: undefined,
      label: qrRes.label,
      subtype: qrType,
      mode: 'qr' as const,
    };
  }, [barcodeType, barcodeValue, qrFields, qrType, subTab]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || subTab === 'bulk' || !activeValidation.valid || !activeValidation.payload) return;
    void renderCodeToCanvas(canvas, {
      mode: activeValidation.mode,
      payload: activeValidation.payload,
      barcodeType,
      style,
    }).catch(() => {});
  }, [activeValidation, barcodeType, style, subTab]);

  const updateQrField = (key: string, val: string | boolean) => {
    setQrFields((prev) => ({ ...prev, [key]: val }));
  };

  const handleSelectQrType = (nextType: QrTemplateType) => {
    setQrType(nextType);
    setQrFields(getDefaultQrFields(nextType));
  };

  const handleSelectBarcodeType = (nextType: Barcode1DType) => {
    setBarcodeType(nextType);
    setBarcodeValue(BARCODE_DEFAULT_SAMPLES[nextType]);
  };

  const handleLogoUpload = (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      setNotice('Please choose a logo image smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setStyle((prev) => ({ ...prev, logoDataUrl: reader.result as string, ecc: 'H' }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExport = async (fmt: ExportFormat) => {
    if (!activeValidation.valid) return;
    setNotice(null);
    await exportCodeFile(fmt, activeValidation.label, {
      mode: activeValidation.mode,
      payload: activeValidation.payload,
      barcodeType,
      style,
    });
  };

  const handleCopyImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !activeValidation.valid) return;
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        await navigator.clipboard.writeText(activeValidation.payload);
        setNotice('Image clipboard unsupported here: encoded text copied instead.');
        return;
      }
      const blob = await canvasToPngBlob(canvas);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedImg(true);
      setTimeout(() => setCopiedImg(false), 1600);
    } catch {
      setNotice('Could not copy image to clipboard in this browser.');
    }
  };

  const handleShareImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !activeValidation.valid) return;
    try {
      const blob = await canvasToPngBlob(canvas);
      const file = new File([blob], 'barcode-studio.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: activeValidation.label,
          text: activeValidation.payload,
          files: [file],
        });
        return;
      }
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: activeValidation.label, text: activeValidation.payload });
        return;
      }
      setNotice('Web Share API is unavailable on this browser; use PNG or SVG export.');
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setNotice('Could not share generated code.');
      }
    }
  };

  const handleSaveToHistory = () => {
    if (!activeValidation.valid) return;
    const styleWithoutLogo = {
      fgColor: style.fgColor,
      bgColor: style.bgColor,
      size: style.size,
      margin: style.margin,
      ecc: style.ecc,
      displayValue: style.displayValue,
    };
    onSaveGenerated({
      id: crypto.randomUUID(),
      mode: activeValidation.mode,
      subtype: activeValidation.subtype,
      payload: activeValidation.payload,
      label: activeValidation.label,
      style: styleWithoutLogo,
      timestamp: new Date().toISOString(),
      pinned: false,
    });
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 1500);
  };

  const bulkRows = useMemo(() => {
    return bulkText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, index) => {
        const commaIdx = line.indexOf(',');
        const value = (commaIdx > 0 ? line.slice(0, commaIdx) : line).trim().replace(/^"|"$/g, '');
        const label = (commaIdx > 0 ? line.slice(commaIdx + 1) : value)
          .trim()
          .replace(/^"|"$/g, '') || `code-${index + 1}`;
        if (bulkFormat === 'qr') {
          return { index: index + 1, value, label, valid: value.length > 0, normalized: value, error: value ? undefined : 'Empty row' };
        }
        const check = validate1DBarcode(bulkFormat, value);
        return {
          index: index + 1,
          value,
          label,
          valid: check.valid,
          normalized: check.normalized,
          error: check.error,
        };
      });
  }, [bulkFormat, bulkText]);

  const handleBulkZip = async () => {
    const validRows = bulkRows.filter((r) => r.valid);
    if (validRows.length === 0) {
      setNotice('No valid rows to export.');
      return;
    }
    setBulkBusy(true);
    setNotice(null);
    try {
      const zip = new JSZip();
      for (const row of validRows) {
        const safeName =
          row.label.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || `item-${row.index}`;
        const fileName = `${String(row.index).padStart(3, '0')}-${safeName}.${bulkExportKind}`;
        const renderOpts = {
          mode: bulkFormat === 'qr' ? ('qr' as const) : ('1d' as const),
          payload: row.normalized,
          barcodeType: bulkFormat === 'qr' ? 'CODE128' : bulkFormat,
          style,
        };
        if (bulkExportKind === 'svg') {
          const svg = await renderCodeToSvgString(renderOpts);
          zip.file(fileName, svg);
        } else {
          const c = document.createElement('canvas');
          await renderCodeToCanvas(c, renderOpts);
          const blob = await canvasToPngBlob(c);
          zip.file(fileName, blob);
        }
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(`barcode-studio-bulk-${validRows.length}.zip`, zipBlob);
      setNotice(`Exported ${validRows.length} codes into ZIP archive.`);
    } catch {
      setNotice('Bulk ZIP generation failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">{strings.generator.title}</h2>
          <p className="muted-text">{strings.generator.subtitle}</p>
        </div>
        <div className="segmented" role="tablist" aria-label="Generator mode">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'qr'}
            className={subTab === 'qr' ? 'segmented-btn active' : 'segmented-btn'}
            onClick={() => setSubTab('qr')}
          >
            <QrCode size={15} aria-hidden="true" />
            <span>{strings.generator.qrTab}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === '1d'}
            className={subTab === '1d' ? 'segmented-btn active' : 'segmented-btn'}
            onClick={() => setSubTab('1d')}
          >
            <ScanLine size={15} aria-hidden="true" />
            <span>{strings.generator.barcodeTab}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'bulk'}
            className={subTab === 'bulk' ? 'segmented-btn active' : 'segmented-btn'}
            onClick={() => setSubTab('bulk')}
          >
            <Layers size={15} aria-hidden="true" />
            <span>{strings.generator.bulkTab}</span>
          </button>
        </div>
      </div>

      {subTab === 'bulk' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="card space-y-4 lg:col-span-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="field-group">
                <span>Format</span>
                <select
                  className="input"
                  value={bulkFormat}
                  onChange={(e) => setBulkFormat(e.target.value as 'qr' | Barcode1DType)}
                >
                  <option value="qr">QR Code</option>
                  {BARCODE_TYPES.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label} ({b.hint})
                    </option>
                  ))}
                </select>
              </label>

              <label className="field-group">
                <span>Files inside ZIP</span>
                <select
                  className="input"
                  value={bulkExportKind}
                  onChange={(e) => setBulkExportKind(e.target.value as 'png' | 'svg')}
                >
                  <option value="png">PNG images</option>
                  <option value="svg">SVG vectors</option>
                </select>
              </label>
            </div>

            <div className="field-group">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="bulk-textarea">Values (one per line, or value,label)</label>
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      void f.text().then((txt) => setBulkText(txt));
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => csvInputRef.current?.click()}
                >
                  <FileSpreadsheet size={14} aria-hidden="true" />
                  <span>{strings.generator.bulkUploadCsv}</span>
                </button>
              </div>
              <textarea
                id="bulk-textarea"
                rows={8}
                className="input font-mono text-xs"
                value={bulkText}
                placeholder={strings.generator.bulkPlaceholder}
                onChange={(e) => setBulkText(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={bulkBusy || bulkRows.filter((r) => r.valid).length === 0}
              onClick={() => void handleBulkZip()}
            >
              <Download size={16} aria-hidden="true" />
              <span>
                {bulkBusy
                  ? 'Building ZIP...'
                  : `${strings.generator.bulkDownloadZip} (${bulkRows.filter((r) => r.valid).length})`}
              </span>
            </button>

            {notice ? (
              <div role="status" aria-live="polite" className="alert alert-info">
                {notice}
              </div>
            ) : null}
          </section>

          <section className="card space-y-3 lg:col-span-5">
            <h3 className="section-title text-sm">
              Row Validation ({bulkRows.filter((r) => r.valid).length} valid / {bulkRows.length} total)
            </h3>
            <ul className="max-h-80 space-y-1.5 overflow-y-auto text-xs">
              {bulkRows.map((row) => (
                <li
                  key={`${row.index}-${row.value}`}
                  className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 ${
                    row.valid ? 'border-subtle' : 'border-error'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      #{row.index} {row.label}
                    </div>
                    <div className="muted-text truncate font-mono">{row.normalized || row.value}</div>
                    {row.error ? <div className="text-error">{row.error}</div> : null}
                  </div>
                  <span className={`badge ${row.valid ? 'badge-success' : 'badge-error'}`}>
                    {row.valid ? 'OK' : 'Invalid'}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="card space-y-4 lg:col-span-7">
            {subTab === 'qr' ? (
              <>
                <div className="space-y-2">
                  <span className="field-label">{strings.generator.qrTemplateLabel}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {QR_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        className={`chip ${qrType === tpl.id ? 'chip-active' : ''}`}
                        onClick={() => handleSelectQrType(tpl.id)}
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>

                {qrType === 'text' ? (
                  <label className="field-group">
                    <span>Text content</span>
                    <textarea
                      rows={4}
                      className="input"
                      value={String(qrFields.text ?? '')}
                      onChange={(e) => updateQrField('text', e.target.value)}
                    />
                  </label>
                ) : null}

                {qrType === 'url' ? (
                  <label className="field-group">
                    <span>Website URL</span>
                    <input
                      type="url"
                      className="input"
                      placeholder="https://yourstore.in"
                      value={String(qrFields.url ?? '')}
                      onChange={(e) => updateQrField('url', e.target.value)}
                    />
                  </label>
                ) : null}

                {qrType === 'wifi' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="field-group">
                      <span>Network Name (SSID)</span>
                      <input
                        className="input"
                        value={String(qrFields.ssid ?? '')}
                        onChange={(e) => updateQrField('ssid', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Security</span>
                      <select
                        className="input"
                        value={String(qrFields.security ?? 'WPA')}
                        onChange={(e) => updateQrField('security', e.target.value)}
                      >
                        <option value="WPA">WPA / WPA2 / WPA3</option>
                        <option value="WEP">WEP</option>
                        <option value="nopass">Open (no password)</option>
                      </select>
                    </label>
                    {String(qrFields.security ?? 'WPA') !== 'nopass' ? (
                      <label className="field-group sm:col-span-2">
                        <span>Password</span>
                        <input
                          type="text"
                          className="input"
                          value={String(qrFields.password ?? '')}
                          onChange={(e) => updateQrField('password', e.target.value)}
                        />
                      </label>
                    ) : null}
                    <label className="checkbox-row sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={Boolean(qrFields.hidden)}
                        onChange={(e) => updateQrField('hidden', e.target.checked)}
                      />
                      <span>Hidden network</span>
                    </label>
                  </div>
                ) : null}

                {qrType === 'email' ? (
                  <div className="space-y-3">
                    <label className="field-group">
                      <span>Recipient Email</span>
                      <input
                        type="email"
                        className="input"
                        value={String(qrFields.to ?? '')}
                        onChange={(e) => updateQrField('to', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Subject (optional)</span>
                      <input
                        className="input"
                        value={String(qrFields.subject ?? '')}
                        onChange={(e) => updateQrField('subject', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Body (optional)</span>
                      <textarea
                        rows={3}
                        className="input"
                        value={String(qrFields.body ?? '')}
                        onChange={(e) => updateQrField('body', e.target.value)}
                      />
                    </label>
                  </div>
                ) : null}

                {qrType === 'phone' ? (
                  <label className="field-group">
                    <span>Phone Number</span>
                    <input
                      type="tel"
                      className="input"
                      value={String(qrFields.phone ?? '')}
                      onChange={(e) => updateQrField('phone', e.target.value)}
                    />
                  </label>
                ) : null}

                {qrType === 'sms' ? (
                  <div className="space-y-3">
                    <label className="field-group">
                      <span>Recipient Number</span>
                      <input
                        type="tel"
                        className="input"
                        value={String(qrFields.phone ?? '')}
                        onChange={(e) => updateQrField('phone', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Message</span>
                      <textarea
                        rows={3}
                        className="input"
                        value={String(qrFields.message ?? '')}
                        onChange={(e) => updateQrField('message', e.target.value)}
                      />
                    </label>
                  </div>
                ) : null}

                {qrType === 'vcard' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="field-group">
                      <span>First Name</span>
                      <input
                        className="input"
                        value={String(qrFields.firstName ?? '')}
                        onChange={(e) => updateQrField('firstName', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Last Name</span>
                      <input
                        className="input"
                        value={String(qrFields.lastName ?? '')}
                        onChange={(e) => updateQrField('lastName', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Organization</span>
                      <input
                        className="input"
                        value={String(qrFields.org ?? '')}
                        onChange={(e) => updateQrField('org', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Job Title</span>
                      <input
                        className="input"
                        value={String(qrFields.title ?? '')}
                        onChange={(e) => updateQrField('title', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Phone</span>
                      <input
                        type="tel"
                        className="input"
                        value={String(qrFields.phone ?? '')}
                        onChange={(e) => updateQrField('phone', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Email</span>
                      <input
                        type="email"
                        className="input"
                        value={String(qrFields.email ?? '')}
                        onChange={(e) => updateQrField('email', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Website</span>
                      <input
                        type="url"
                        className="input"
                        value={String(qrFields.url ?? '')}
                        onChange={(e) => updateQrField('url', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Address</span>
                      <input
                        className="input"
                        value={String(qrFields.address ?? '')}
                        onChange={(e) => updateQrField('address', e.target.value)}
                      />
                    </label>
                  </div>
                ) : null}

                {qrType === 'event' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="field-group sm:col-span-2">
                      <span>Event Title</span>
                      <input
                        className="input"
                        value={String(qrFields.summary ?? '')}
                        onChange={(e) => updateQrField('summary', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Start</span>
                      <input
                        type="datetime-local"
                        className="input"
                        value={String(qrFields.start ?? '')}
                        onChange={(e) => updateQrField('start', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>End</span>
                      <input
                        type="datetime-local"
                        className="input"
                        value={String(qrFields.end ?? '')}
                        onChange={(e) => updateQrField('end', e.target.value)}
                      />
                    </label>
                    <label className="field-group sm:col-span-2">
                      <span>Location</span>
                      <input
                        className="input"
                        value={String(qrFields.location ?? '')}
                        onChange={(e) => updateQrField('location', e.target.value)}
                      />
                    </label>
                    <label className="field-group sm:col-span-2">
                      <span>Description</span>
                      <input
                        className="input"
                        value={String(qrFields.description ?? '')}
                        onChange={(e) => updateQrField('description', e.target.value)}
                      />
                    </label>
                  </div>
                ) : null}

                {qrType === 'geo' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="field-group">
                      <span>Latitude</span>
                      <input
                        className="input"
                        value={String(qrFields.lat ?? '')}
                        onChange={(e) => updateQrField('lat', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Longitude</span>
                      <input
                        className="input"
                        value={String(qrFields.lng ?? '')}
                        onChange={(e) => updateQrField('lng', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Label (optional)</span>
                      <input
                        className="input"
                        value={String(qrFields.label ?? '')}
                        onChange={(e) => updateQrField('label', e.target.value)}
                      />
                    </label>
                  </div>
                ) : null}

                {qrType === 'upi' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="field-group">
                      <span>Payee UPI ID (VPA)</span>
                      <input
                        className="input"
                        placeholder="storehandle@okaxis"
                        value={String(qrFields.pa ?? '')}
                        onChange={(e) => updateQrField('pa', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Payee Name</span>
                      <input
                        className="input"
                        value={String(qrFields.pn ?? '')}
                        onChange={(e) => updateQrField('pn', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Amount (INR, optional)</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="input"
                        value={String(qrFields.am ?? '')}
                        onChange={(e) => updateQrField('am', e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span>Transaction Note</span>
                      <input
                        className="input"
                        value={String(qrFields.tn ?? '')}
                        onChange={(e) => updateQrField('tn', e.target.value)}
                      />
                    </label>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  <span className="field-label">{strings.generator.barcodeTypeLabel}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {BARCODE_TYPES.map((bt) => (
                      <button
                        key={bt.id}
                        type="button"
                        className={`chip ${barcodeType === bt.id ? 'chip-active' : ''}`}
                        onClick={() => handleSelectBarcodeType(bt.id)}
                      >
                        {bt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="field-group">
                  <span>
                    Value ({BARCODE_TYPES.find((b) => b.id === barcodeType)?.hint})
                  </span>
                  <input
                    className="input font-mono"
                    value={barcodeValue}
                    onChange={(e) => setBarcodeValue(e.target.value)}
                  />
                </label>

                {activeValidation.checkDigit ? (
                  <div className="alert alert-info text-xs">
                    {strings.generator.checkDigitComputed}:{' '}
                    <strong>{activeValidation.checkDigit}</strong> → Full code:{' '}
                    <code className="font-mono">{activeValidation.payload}</code>
                  </div>
                ) : null}
              </div>
            )}

            {activeValidation.error ? (
              <div role="alert" className="alert alert-error">
                {activeValidation.error}
              </div>
            ) : null}

            <div className="divider" />

            <div className="space-y-3">
              <h3 className="section-title text-sm">{strings.generator.customization}</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="field-group">
                  <span>{strings.generator.fgColor}</span>
                  <div className="color-input-wrap">
                    <input
                      type="color"
                      aria-label={strings.generator.fgColor}
                      value={style.fgColor}
                      onChange={(e) => setStyle((p) => ({ ...p, fgColor: e.target.value }))}
                    />
                    <span className="font-mono text-xs">{style.fgColor}</span>
                  </div>
                </label>

                <label className="field-group">
                  <span>{strings.generator.bgColor}</span>
                  <div className="color-input-wrap">
                    <input
                      type="color"
                      aria-label={strings.generator.bgColor}
                      value={style.bgColor}
                      onChange={(e) => setStyle((p) => ({ ...p, bgColor: e.target.value }))}
                    />
                    <span className="font-mono text-xs">{style.bgColor}</span>
                  </div>
                </label>

                <label className="field-group">
                  <span>
                    {strings.generator.sizePx}: {style.size}
                  </span>
                  <input
                    type="range"
                    min={160}
                    max={480}
                    step={20}
                    value={style.size}
                    onChange={(e) => setStyle((p) => ({ ...p, size: Number(e.target.value) }))}
                  />
                </label>

                <label className="field-group">
                  <span>
                    {strings.generator.marginModules}: {style.margin}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={6}
                    step={1}
                    value={style.margin}
                    onChange={(e) => setStyle((p) => ({ ...p, margin: Number(e.target.value) }))}
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                {subTab === 'qr' ? (
                  <>
                    <label className="field-group w-40">
                      <span>{strings.generator.eccLevel}</span>
                      <select
                        className="input"
                        value={style.logoDataUrl ? 'H' : style.ecc}
                        disabled={Boolean(style.logoDataUrl)}
                        onChange={(e) =>
                          setStyle((p) => ({ ...p, ecc: e.target.value as QrErrorCorrection }))
                        }
                      >
                        <option value="L">L (7%)</option>
                        <option value="M">M (15%)</option>
                        <option value="Q">Q (25%)</option>
                        <option value="H">H (30%)</option>
                      </select>
                    </label>

                    <div className="flex items-end gap-2 pt-5">
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleLogoUpload(f);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => logoInputRef.current?.click()}
                      >
                        <ImageIcon size={14} aria-hidden="true" />
                        <span>{strings.generator.centerLogo}</span>
                      </button>
                      {style.logoDataUrl ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setStyle((p) => ({ ...p, logoDataUrl: null }))}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          <span>{strings.generator.removeLogo}</span>
                        </button>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={style.displayValue}
                      onChange={(e) => setStyle((p) => ({ ...p, displayValue: e.target.checked }))}
                    />
                    <span>{strings.generator.showText}</span>
                  </label>
                )}
              </div>
            </div>
          </section>

          <section className="card flex flex-col justify-between gap-4 lg:col-span-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="section-title text-sm">{strings.generator.livePreview}</h3>
                <span className={`badge ${activeValidation.valid ? 'badge-success' : 'badge-error'}`}>
                  {activeValidation.valid ? strings.generator.validBadge : strings.generator.invalidBadge}
                </span>
              </div>

              <div className="preview-stage">
                {activeValidation.valid ? (
                  <canvas
                    ref={canvasRef}
                    aria-label="Generated barcode preview"
                    className="max-w-full h-auto rounded-md"
                  />
                ) : (
                  <p className="muted-text text-center text-sm">
                    {activeValidation.error || 'Enter valid input to render preview.'}
                  </p>
                )}
              </div>

              {activeValidation.valid ? (
                <pre className="raw-payload text-xs">{activeValidation.payload}</pre>
              ) : null}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {(['png', 'svg', 'pdf'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    disabled={!activeValidation.valid}
                    className={`btn btn-sm ${
                      fmt === defaultExportFormat ? 'btn-primary' : 'btn-secondary'
                    }`}
                    onClick={() => void handleExport(fmt)}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>{fmt.toUpperCase()}</span>
                  </button>
                ))}
                <button
                  type="button"
                  disabled={!activeValidation.valid}
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleCopyImage()}
                >
                  {copiedImg ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedImg ? strings.common.copied : strings.generator.copyImage}</span>
                </button>
                <button
                  type="button"
                  disabled={!activeValidation.valid}
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleShareImage()}
                >
                  <Share2 size={14} />
                  <span>{strings.common.share}</span>
                </button>
              </div>

              <button
                type="button"
                disabled={!activeValidation.valid}
                className="btn btn-primary w-full"
                onClick={handleSaveToHistory}
              >
                {savedFlag ? <Check size={15} /> : <BookmarkPlus size={15} />}
                <span>{savedFlag ? 'Saved to Library' : strings.generator.saveHistory}</span>
              </button>

              {notice ? (
                <div role="status" aria-live="polite" className="alert alert-info text-xs">
                  {notice}
                </div>
              ) : null}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
