import type {
  AppSettings,
  GeneratedHistoryItem,
  ScanHistoryItem,
} from '@/types/barcode';
import type { BillListItem } from '@/types/product';

const SCANS_KEY = 'barcode-studio:scans';
const GENERATED_KEY = 'barcode-studio:generated';
const SETTINGS_KEY = 'barcode-studio:settings';
const BILL_LIST_KEY = 'barcode-studio:bill-list';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  soundEnabled: true,
  vibrationEnabled: true,
  defaultCamera: 'environment',
  defaultExportFormat: 'png',
};

function safeGetJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSetJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or private mode storage restrictions
  }
}

export function loadScanHistory(): ScanHistoryItem[] {
  const list = safeGetJson<unknown>(SCANS_KEY, []);
  return Array.isArray(list) ? (list as ScanHistoryItem[]) : [];
}

export function saveScanHistory(items: ScanHistoryItem[]): void {
  safeSetJson(SCANS_KEY, items);
}

export function loadGeneratedHistory(): GeneratedHistoryItem[] {
  const list = safeGetJson<unknown>(GENERATED_KEY, []);
  return Array.isArray(list) ? (list as GeneratedHistoryItem[]) : [];
}

export function saveGeneratedHistory(items: GeneratedHistoryItem[]): void {
  safeSetJson(GENERATED_KEY, items);
}

export function loadSettings(): AppSettings {
  const stored = safeGetJson<Partial<AppSettings>>(SETTINGS_KEY, {});
  let theme = stored.theme;
  if (theme !== 'light' && theme !== 'dark') {
    const domTheme = document.documentElement.getAttribute('data-theme');
    theme = domTheme === 'dark' ? 'dark' : 'light';
  }
  return {
    theme,
    soundEnabled: stored.soundEnabled ?? DEFAULT_SETTINGS.soundEnabled,
    vibrationEnabled: stored.vibrationEnabled ?? DEFAULT_SETTINGS.vibrationEnabled,
    defaultCamera: stored.defaultCamera === 'user' ? 'user' : 'environment',
    defaultExportFormat:
      stored.defaultExportFormat === 'svg' || stored.defaultExportFormat === 'pdf'
        ? stored.defaultExportFormat
        : 'png',
  };
}

export function saveSettings(settings: AppSettings): void {
  safeSetJson(SETTINGS_KEY, settings);
  try {
    localStorage.setItem('barcode-studio:theme', settings.theme);
  } catch {
    // Ignore
  }
  document.documentElement.setAttribute('data-theme', settings.theme);
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function historyToCsv(
  tab: 'scans' | 'generated',
  scans: ScanHistoryItem[],
  generated: GeneratedHistoryItem[],
): string {
  if (tab === 'scans') {
    const header = ['id', 'format', 'kind', 'rawText', 'timestamp', 'pinned'].join(',');
    const rows = scans.map((s) =>
      [s.id, s.format, s.kind, s.rawText, s.timestamp, String(s.pinned)]
        .map(escapeCsvCell)
        .join(','),
    );
    return [header, ...rows].join('\n');
  }
  const header = ['id', 'mode', 'subtype', 'label', 'payload', 'timestamp', 'pinned'].join(',');
  const rows = generated.map((g) =>
    [g.id, g.mode, g.subtype, g.label, g.payload, g.timestamp, String(g.pinned)]
      .map(escapeCsvCell)
      .join(','),
  );
  return [header, ...rows].join('\n');
}

export function parseImportedHistoryJson(rawJson: string): {
  scans: ScanHistoryItem[];
  generated: GeneratedHistoryItem[];
} {
  const parsed = JSON.parse(rawJson) as {
    scans?: unknown;
    generated?: unknown;
  };
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('JSON file must be an object with scans or generated arrays.');
  }

  const scans: ScanHistoryItem[] = Array.isArray(parsed.scans)
    ? parsed.scans.filter(
        (x): x is ScanHistoryItem =>
          Boolean(x && typeof x === 'object' && typeof (x as ScanHistoryItem).rawText === 'string'),
      ).map((x) => ({
        id: String(x.id || crypto.randomUUID()),
        rawText: x.rawText,
        format: String(x.format || 'QR_CODE'),
        kind: x.kind || 'text',
        timestamp: String(x.timestamp || new Date().toISOString()),
        pinned: Boolean(x.pinned),
      }))
    : [];

  const generated: GeneratedHistoryItem[] = Array.isArray(parsed.generated)
    ? parsed.generated.filter(
        (x): x is GeneratedHistoryItem =>
          Boolean(x && typeof x === 'object' && typeof (x as GeneratedHistoryItem).payload === 'string'),
      ).map((x) => ({
        id: String(x.id || crypto.randomUUID()),
        mode: x.mode === '1d' ? '1d' : 'qr',
        subtype: String(x.subtype || 'text'),
        payload: x.payload,
        label: String(x.label || x.payload.slice(0, 32)),
        style: x.style ?? {
          fgColor: '#0f172a',
          bgColor: '#ffffff',
          size: 280,
          margin: 2,
          ecc: 'M',
          displayValue: true,
        },
        timestamp: String(x.timestamp || new Date().toISOString()),
        pinned: Boolean(x.pinned),
      }))
    : [];

  return { scans, generated };
}

export function loadBillList(): BillListItem[] {
  const list = safeGetJson<unknown>(BILL_LIST_KEY, []);
  return Array.isArray(list) ? (list as BillListItem[]) : [];
}

export function saveBillList(items: BillListItem[]): void {
  safeSetJson(BILL_LIST_KEY, items);
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
