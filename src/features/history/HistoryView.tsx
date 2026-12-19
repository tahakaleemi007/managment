import {
  Check,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { strings } from '@/i18n/strings';
import { downloadBlob, historyToCsv, parseImportedHistoryJson } from '@/lib/storage';
import type { GeneratedHistoryItem, ScanHistoryItem } from '@/types/barcode';

interface HistoryViewProps {
  scans: ScanHistoryItem[];
  generated: GeneratedHistoryItem[];
  onTogglePinScan: (id: string) => void;
  onDeleteScan: (id: string) => void;
  onClearScans: () => void;
  onTogglePinGenerated: (id: string) => void;
  onDeleteGenerated: (id: string) => void;
  onClearGenerated: () => void;
  onImportHistory: (data: { scans: ScanHistoryItem[]; generated: GeneratedHistoryItem[] }) => void;
  onRegenerate: (item: GeneratedHistoryItem) => void;
}

export function HistoryView({
  scans,
  generated,
  onTogglePinScan,
  onDeleteScan,
  onClearScans,
  onTogglePinGenerated,
  onDeleteGenerated,
  onClearGenerated,
  onImportHistory,
  onRegenerate,
}: HistoryViewProps) {
  const [tab, setTab] = useState<'scans' | 'generated'>('scans');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const availableFormats = useMemo(() => {
    const set = new Set<string>();
    if (tab === 'scans') {
      scans.forEach((s) => set.add(s.format));
    } else {
      generated.forEach((g) => set.add(g.subtype));
    }
    return [...set].sort();
  }, [generated, scans, tab]);

  const filteredScans = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scans
      .filter((s) => {
        if (pinnedOnly && !s.pinned) return false;
        if (typeFilter !== 'all' && s.format !== typeFilter) return false;
        if (!q) return true;
        return (
          s.rawText.toLowerCase().includes(q) ||
          s.format.toLowerCase().includes(q) ||
          s.kind.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [pinnedOnly, query, scans, typeFilter]);

  const filteredGenerated = useMemo(() => {
    const q = query.trim().toLowerCase();
    return generated
      .filter((g) => {
        if (pinnedOnly && !g.pinned) return false;
        if (typeFilter !== 'all' && g.subtype !== typeFilter) return false;
        if (!q) return true;
        return (
          g.label.toLowerCase().includes(q) ||
          g.payload.toLowerCase().includes(q) ||
          g.subtype.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [generated, pinnedOnly, query, typeFilter]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1400);
    } catch {
      setNotice('Clipboard unavailable in this browser.');
    }
  };

  const handleExportCsv = () => {
    const csv = historyToCsv(tab, scans, generated);
    downloadBlob(`barcode-studio-${tab}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), scans, generated }, null, 2);
    downloadBlob(
      'barcode-studio-library.json',
      new Blob([payload], { type: 'application/json;charset=utf-8' }),
    );
  };

  const handleImportFile = async (file: File) => {
    setNotice(null);
    try {
      const txt = await file.text();
      const imported = parseImportedHistoryJson(txt);
      onImportHistory(imported);
      setNotice(
        `Imported ${imported.scans.length} scans and ${imported.generated.length} generated codes.`,
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Invalid JSON history file.');
    }
  };

  const activeCount = tab === 'scans' ? scans.length : generated.length;

  return (
    <div className="space-y-4">
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="section-title">{strings.history.title}</h2>
            <p className="muted-text text-xs">
              Stored locally in your browser. Nothing leaves this device.
            </p>
          </div>

          <div className="segmented" role="tablist" aria-label="History sections">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'scans'}
              className={tab === 'scans' ? 'segmented-btn active' : 'segmented-btn'}
              onClick={() => {
                setTab('scans');
                setTypeFilter('all');
                setConfirmClear(false);
              }}
            >
              {strings.history.scansTab} ({scans.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'generated'}
              className={tab === 'generated' ? 'segmented-btn active' : 'segmented-btn'}
              onClick={() => {
                setTab('generated');
                setTypeFilter('all');
                setConfirmClear(false);
              }}
            >
              {strings.history.generatedTab} ({generated.length})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="relative sm:col-span-5">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-60"
            />
            <input
              type="search"
              className="input pl-9"
              aria-label={strings.history.searchPlaceholder}
              placeholder={strings.history.searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <select
            className="input sm:col-span-3"
            aria-label="Filter by format"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="all">{strings.history.allFormats}</option>
            {availableFormats.map((fmt) => (
              <option key={fmt} value={fmt}>
                {fmt}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`btn sm:col-span-2 ${pinnedOnly ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setPinnedOnly((v) => !v)}
            aria-pressed={pinnedOnly}
          >
            <Star size={14} aria-hidden="true" />
            <span>{strings.history.pinnedOnly}</span>
          </button>

          <div className="flex items-center justify-end gap-1.5 sm:col-span-2">
            {activeCount > 0 ? (
              confirmClear ? (
                <div className="flex gap-1">
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      if (tab === 'scans') onClearScans();
                      else onClearGenerated();
                      setConfirmClear(false);
                    }}
                  >
                    {strings.common.confirm}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setConfirmClear(false)}
                  >
                    {strings.common.cancel}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmClear(true)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>{strings.common.clearAll}</span>
                </button>
              )
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={activeCount === 0}
            onClick={handleExportCsv}
          >
            <FileSpreadsheet size={14} aria-hidden="true" />
            <span>{strings.history.exportCsv}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={scans.length === 0 && generated.length === 0}
            onClick={handleExportJson}
          >
            <FileJson size={14} aria-hidden="true" />
            <span>{strings.history.exportJson}</span>
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => importInputRef.current?.click()}
          >
            <Upload size={14} aria-hidden="true" />
            <span>{strings.history.importJson}</span>
          </button>
        </div>

        {notice ? (
          <div role="status" className="alert alert-info text-xs">
            {notice}
          </div>
        ) : null}
      </div>

      {tab === 'scans' ? (
        filteredScans.length === 0 ? (
          <div className="card py-10 text-center">
            <p className="muted-text text-sm">{strings.history.emptyScans}</p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredScans.map((item) => (
              <li key={item.id} className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="badge badge-accent">{item.format}</span>
                    <span className="badge">{item.kind}</span>
                    <span className="muted-text">{new Date(item.timestamp).toLocaleString()}</span>
                  </div>
                  <p className="break-all font-mono text-sm">{item.rawText}</p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    className={`icon-btn ${item.pinned ? 'icon-btn-pinned' : ''}`}
                    aria-label={item.pinned ? 'Unpin scan' : 'Pin scan'}
                    onClick={() => onTogglePinScan(item.id)}
                  >
                    <Star size={15} fill={item.pinned ? 'currentColor' : 'none'} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleCopy(item.id, item.rawText)}
                  >
                    {copiedId === item.id ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedId === item.id ? strings.common.copied : strings.common.copy}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      onRegenerate({
                        id: item.id,
                        mode: item.format.includes('QR') ? 'qr' : '1d',
                        subtype:
                          item.format === 'EAN_13'
                            ? 'EAN13'
                            : item.format === 'EAN_8'
                              ? 'EAN8'
                              : item.format === 'UPC_A'
                                ? 'UPC'
                                : item.format === 'CODE_39'
                                  ? 'CODE39'
                                  : item.format === 'CODABAR'
                                    ? 'codabar'
                                    : 'CODE128',
                        payload: item.rawText,
                        label: item.rawText.slice(0, 32),
                        style: {
                          fgColor: '#0f172a',
                          bgColor: '#ffffff',
                          size: 280,
                          margin: 2,
                          ecc: 'M',
                          displayValue: true,
                        },
                        timestamp: item.timestamp,
                        pinned: item.pinned,
                      })
                    }
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    <span>{strings.history.regenerate}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={strings.common.delete}
                    onClick={() => onDeleteScan(item.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : filteredGenerated.length === 0 ? (
        <div className="card py-10 text-center">
          <p className="muted-text text-sm">{strings.history.emptyGenerated}</p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {filteredGenerated.map((item) => (
            <li key={item.id} className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="badge badge-accent">
                    {item.mode.toUpperCase()} · {item.subtype}
                  </span>
                  <span className="font-semibold">{item.label}</span>
                  <span className="muted-text">{new Date(item.timestamp).toLocaleString()}</span>
                </div>
                <p className="muted-text break-all font-mono text-xs">{item.payload}</p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  className={`icon-btn ${item.pinned ? 'icon-btn-pinned' : ''}`}
                  aria-label={item.pinned ? 'Unpin code' : 'Pin code'}
                  onClick={() => onTogglePinGenerated(item.id)}
                >
                  <Star size={15} fill={item.pinned ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleCopy(item.id, item.payload)}
                >
                  {copiedId === item.id ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedId === item.id ? strings.common.copied : strings.common.copy}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onRegenerate(item)}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>{strings.history.regenerate}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={strings.common.delete}
                  onClick={() => onDeleteGenerated(item.id)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
