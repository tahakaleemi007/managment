export type AppTab =
  | 'scanner'
  | 'products'
  | 'inventory'
  | 'reports'
  | 'generator'
  | 'history'
  | 'settings';

export type ThemeMode = 'light' | 'dark';

export type CameraFacing = 'environment' | 'user';

export type ExportFormat = 'png' | 'svg' | 'pdf';

export type QrErrorCorrection = 'L' | 'M' | 'Q' | 'H';

export type QrTemplateType =
  | 'text'
  | 'url'
  | 'wifi'
  | 'email'
  | 'phone'
  | 'sms'
  | 'vcard'
  | 'event'
  | 'geo'
  | 'upi';

export type Barcode1DType =
  | 'CODE128'
  | 'CODE39'
  | 'EAN13'
  | 'EAN8'
  | 'UPC'
  | 'ITF14'
  | 'codabar';

export type GeneratorMode = 'qr' | '1d';

export interface BarcodeStyleOptions {
  fgColor: string;
  bgColor: string;
  size: number;
  margin: number;
  ecc: QrErrorCorrection;
  displayValue: boolean;
  logoDataUrl: string | null;
}

export interface GeneratorConfig {
  mode: GeneratorMode;
  qrType: QrTemplateType;
  barcodeType: Barcode1DType;
  payload: string;
  qrFields: Record<string, string | boolean>;
  barcodeValue: string;
  style: BarcodeStyleOptions;
}

export type SmartResultKind =
  | 'url'
  | 'wifi'
  | 'email'
  | 'phone'
  | 'sms'
  | 'vcard'
  | 'geo'
  | 'event'
  | 'product'
  | 'text';

export interface SmartAction {
  id: string;
  label: string;
  kind: 'link' | 'copy' | 'download-vcf' | 'download-ics';
  href?: string;
  copyText?: string;
  filename?: string;
  fileContent?: string;
}

export interface ParsedScanResult {
  kind: SmartResultKind;
  title: string;
  fields: Array<{ label: string; value: string; sensitive?: boolean }>;
  actions: SmartAction[];
}

export interface ScanHistoryItem {
  id: string;
  rawText: string;
  format: string;
  kind: SmartResultKind;
  timestamp: string;
  pinned: boolean;
}

export interface GeneratedHistoryItem {
  id: string;
  mode: GeneratorMode;
  subtype: string;
  payload: string;
  label: string;
  style: Omit<BarcodeStyleOptions, 'logoDataUrl'>;
  timestamp: string;
  pinned: boolean;
}

export interface AppSettings {
  theme: ThemeMode;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  defaultCamera: CameraFacing;
  defaultExportFormat: ExportFormat;
}
