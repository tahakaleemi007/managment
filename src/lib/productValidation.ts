import {
  GST_SLABS,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  type Product,
  type ProductFormDraft,
  type ProductFormErrors,
  type ProductUnit,
  type ProductWritePayload,
} from '@/types/product';

const HTML_TAGS_RE = /<[^>]*>/g;
const MAX_DECIMAL_2_RE = /^\d+(\.\d{1,2})?$/;
const MAX_DECIMAL_3_RE = /^\d+(\.\d{1,3})?$/;

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if ((code >= 0 && code <= 31) || code === 127) {
      out += ' ';
    } else {
      out += input[i]!;
    }
  }
  return out;
}

export function sanitizeText(value: string | null | undefined, maxLength: number): string | null {
  if (value === null || value === undefined) return null;
  const cleaned = stripControlChars(value)
    .replace(HTML_TAGS_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

export function sanitizeBarcode(value: string | null | undefined): string {
  return sanitizeText(value, 128) ?? '';
}

export function isPresetGst(gstPercent: number): boolean {
  return GST_SLABS.some((slab) => slab === gstPercent);
}

export function createEmptyDraft(barcode = ''): ProductFormDraft {
  return {
    barcode: sanitizeBarcode(barcode),
    name: '',
    price: '',
    gstPreset: '18',
    customGst: '',
    priceIncludesGst: true,
    categorySelect: '',
    customCategory: '',
    brand: '',
    variant: '',
    sku: '',
    hsnCode: '',
    costPrice: '',
    stockQuantity: '',
    unit: '',
    description: '',
    imageUrl: '',
    lowStockThreshold: '5',
    parentProductId: '',
  };
}

export function draftFromProduct(product: Product): ProductFormDraft {
  const presetMatch = isPresetGst(product.gst_percent) ? String(product.gst_percent) : 'custom';
  const isKnownCategory =
    product.category &&
    (PRODUCT_CATEGORIES as readonly string[]).includes(product.category);

  return {
    barcode: product.barcode,
    name: product.name,
    price: String(product.price),
    gstPreset: presetMatch,
    customGst: presetMatch === 'custom' ? String(product.gst_percent) : '',
    priceIncludesGst: product.price_includes_gst,
    categorySelect: product.category ? (isKnownCategory ? product.category : 'custom') : '',
    customCategory: product.category && !isKnownCategory ? product.category : '',
    brand: product.brand ?? '',
    variant: product.variant ?? '',
    sku: product.sku ?? '',
    hsnCode: product.hsn_code ?? '',
    costPrice: product.cost_price !== null ? String(product.cost_price) : '',
    stockQuantity: product.stock_quantity !== null ? String(product.stock_quantity) : '',
    unit: product.unit ?? '',
    description: product.description ?? '',
    imageUrl: product.image_url ?? '',
    lowStockThreshold: String(product.low_stock_threshold ?? 5),
    parentProductId: product.parent_product_id ?? '',
  };
}

function parseOptionalNonNegativeNumber(raw: string, decimals: 2 | 3): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const re = decimals === 2 ? MAX_DECIMAL_2_RE : MAX_DECIMAL_3_RE;
  if (!re.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > 999999999.99) return null;
  return num;
}

function sanitizeOptionalHttpUrl(raw: string): string | null {
  const cleaned = sanitizeText(raw, 500);
  if (!cleaned) return null;
  if (!/^https?:\/\//i.test(cleaned)) return null;
  return cleaned;
}

export function resolveDraftGstPercent(draft: ProductFormDraft): {
  value: number | null;
  error?: string;
} {
  const raw = draft.gstPreset === 'custom' ? draft.customGst.trim() : draft.gstPreset.trim();
  if (!raw) {
    return { value: null, error: 'Enter a GST percentage (0 to 100).' };
  }
  if (!MAX_DECIMAL_2_RE.test(raw)) {
    return { value: null, error: 'GST % must be a number (0–100, max 2 decimals).' };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    return { value: null, error: 'GST % must be between 0 and 100.' };
  }
  return { value: num };
}

export function validateProductDraft(draft: ProductFormDraft): {
  valid: boolean;
  errors: ProductFormErrors;
  payload?: ProductWritePayload;
} {
  const errors: ProductFormErrors = {};

  const barcode = sanitizeBarcode(draft.barcode);
  if (!barcode) {
    errors.barcode = 'Barcode is required.';
  }

  const name = sanitizeText(draft.name, 200) ?? '';
  if (name.length < 2) {
    errors.name = 'Product name must be at least 2 characters.';
  } else if (name.length > 100) {
    errors.name = 'Product name must be 100 characters or fewer.';
  }

  const priceRaw = draft.price.trim();
  let parsedPrice = 0;
  if (!priceRaw) {
    errors.price = 'Price is required.';
  } else if (!MAX_DECIMAL_2_RE.test(priceRaw)) {
    errors.price = 'Enter a valid price with up to 2 decimals.';
  } else {
    parsedPrice = Number(priceRaw);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      errors.price = 'Price must be greater than ₹0.';
    } else if (parsedPrice > 999999999.99) {
      errors.price = 'Price is too large.';
    }
  }

  const gstResult = resolveDraftGstPercent(draft);
  if (gstResult.error || gstResult.value === null) {
    errors.gstPercent = gstResult.error ?? 'Invalid GST %.';
  }

  if (Object.keys(errors).length > 0 || gstResult.value === null) {
    return { valid: false, errors };
  }

  const rawCategory =
    draft.categorySelect === 'custom' ? draft.customCategory : draft.categorySelect;
  const unitCandidate = draft.unit.trim() as ProductUnit;
  const unit = (PRODUCT_UNITS as readonly string[]).includes(unitCandidate)
    ? unitCandidate
    : null;

  const rawThreshold = parseOptionalNonNegativeNumber(draft.lowStockThreshold ?? '', 3);
  const parentId = sanitizeText(draft.parentProductId, 64);

  return {
    valid: true,
    errors: {},
    payload: {
      barcode,
      name,
      price: parsedPrice,
      gst_percent: gstResult.value,
      price_includes_gst: draft.priceIncludesGst,
      category: sanitizeText(rawCategory, 60),
      brand: sanitizeText(draft.brand, 80),
      variant: sanitizeText(draft.variant, 80),
      sku: sanitizeText(draft.sku, 64),
      hsn_code: sanitizeText(draft.hsnCode, 20),
      cost_price: parseOptionalNonNegativeNumber(draft.costPrice, 2),
      stock_quantity: parseOptionalNonNegativeNumber(draft.stockQuantity, 3),
      unit,
      description: sanitizeText(draft.description, 1000),
      image_url: sanitizeOptionalHttpUrl(draft.imageUrl),
      low_stock_threshold: rawThreshold ?? 5,
      parent_product_id: parentId,
    },
  };
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

const CSV_COLUMNS = [
  'barcode',
  'name',
  'price',
  'gst_percent',
  'price_includes_gst',
  'category',
  'brand',
  'variant',
  'sku',
  'hsn_code',
  'cost_price',
  'stock_quantity',
  'unit',
  'description',
  'image_url',
  'updated_at',
] as const;

export function productsToCsv(products: Product[]): string {
  const header = CSV_COLUMNS.join(',');
  const rows = products.map((p) =>
    [
      p.barcode,
      p.name,
      String(p.price),
      String(p.gst_percent),
      String(p.price_includes_gst),
      p.category ?? '',
      p.brand ?? '',
      p.variant ?? '',
      p.sku ?? '',
      p.hsn_code ?? '',
      p.cost_price !== null ? String(p.cost_price) : '',
      p.stock_quantity !== null ? String(p.stock_quantity) : '',
      p.unit ?? '',
      p.description ?? '',
      p.image_url ?? '',
      p.updated_at,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  return `\uFEFF${[header, ...rows].join('\n')}`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function productsToExcelXml(products: Product[]): string {
  const headerCells = CSV_COLUMNS.map(
    (col) => `<Cell><Data ss:Type="String">${escapeXml(col)}</Data></Cell>`,
  ).join('');

  const dataRows = products
    .map((p) => {
      const cells: Array<{ type: 'String' | 'Number'; val: string }> = [
        { type: 'String', val: p.barcode },
        { type: 'String', val: p.name },
        { type: 'Number', val: String(p.price) },
        { type: 'Number', val: String(p.gst_percent) },
        { type: 'String', val: p.price_includes_gst ? 'TRUE' : 'FALSE' },
        { type: 'String', val: p.category ?? '' },
        { type: 'String', val: p.brand ?? '' },
        { type: 'String', val: p.variant ?? '' },
        { type: 'String', val: p.sku ?? '' },
        { type: 'String', val: p.hsn_code ?? '' },
        p.cost_price !== null
          ? { type: 'Number', val: String(p.cost_price) }
          : { type: 'String', val: '' },
        p.stock_quantity !== null
          ? { type: 'Number', val: String(p.stock_quantity) }
          : { type: 'String', val: '' },
        { type: 'String', val: p.unit ?? '' },
        { type: 'String', val: p.description ?? '' },
        { type: 'String', val: p.image_url ?? '' },
        { type: 'String', val: p.updated_at },
      ];
      return `<Row>${cells
        .map((c) => `<Cell><Data ss:Type="${c.type}">${escapeXml(c.val)}</Data></Cell>`)
        .join('')}</Row>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="Products">
  <Table>
   <Row>${headerCells}</Row>
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>`;
}

function parseCsvMatrix(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]!;
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function parseBooleanCell(raw: string | undefined, defaultVal = true): boolean {
  if (!raw || !raw.trim()) return defaultVal;
  const v = raw.trim().toLowerCase();
  if (v === 'false' || v === '0' || v === 'no' || v === 'excl' || v === 'exclusive') {
    return false;
  }
  return true;
}

export interface CsvImportRowError {
  rowNumber: number;
  barcode: string;
  reason: string;
}

export interface CsvImportParseResult {
  validRows: ProductWritePayload[];
  invalidRows: CsvImportRowError[];
}

export function parseProductsCsv(csvText: string): CsvImportParseResult {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return {
      validRows: [],
      invalidRows: [
        {
          rowNumber: 1,
          barcode: '',
          reason: 'CSV must include a header row and at least one product row.',
        },
      ],
    };
  }

  const headers = matrix[0]!.map(normalizeHeader);
  const colIdx = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.includes(h));

  const idxBarcode = colIdx(['barcode', 'code', 'ean', 'upc', 'gtin']);
  const idxName = colIdx(['name', 'product_name', 'title']);
  const idxPrice = colIdx(['price', 'mrp', 'selling_price']);
  const idxGst = colIdx(['gst_percent', 'gst', 'gst_%', 'tax']);
  const idxIncl = colIdx(['price_includes_gst', 'includes_gst', 'gst_inclusive']);
  const idxCategory = colIdx(['category']);
  const idxBrand = colIdx(['brand']);
  const idxVariant = colIdx(['variant', 'size', 'color', 'size_color_variant']);
  const idxSku = colIdx(['sku', 'internal_code']);
  const idxHsn = colIdx(['hsn_code', 'hsn']);
  const idxCost = colIdx(['cost_price', 'cost']);
  const idxStock = colIdx(['stock_quantity', 'stock', 'qty', 'quantity']);
  const idxUnit = colIdx(['unit']);
  const idxDesc = colIdx(['description', 'notes']);
  const idxImg = colIdx(['image_url', 'image']);

  if (idxBarcode === -1 || idxName === -1 || idxPrice === -1 || idxGst === -1) {
    return {
      validRows: [],
      invalidRows: [
        {
          rowNumber: 1,
          barcode: '',
          reason: 'CSV header must include barcode, name, price, and gst_percent columns.',
        },
      ],
    };
  }

  const validRows: ProductWritePayload[] = [];
  const invalidRows: CsvImportRowError[] = [];
  const seenBarcodes = new Set<string>();

  for (let r = 1; r < matrix.length; r += 1) {
    const cells = matrix[r]!;
    const get = (idx: number) => (idx >= 0 ? (cells[idx] ?? '') : '');
    const gstStr = get(idxGst).trim();

    const draft: ProductFormDraft = {
      barcode: get(idxBarcode),
      name: get(idxName),
      price: get(idxPrice),
      gstPreset: 'custom',
      customGst: gstStr,
      priceIncludesGst: parseBooleanCell(get(idxIncl), true),
      categorySelect: 'custom',
      customCategory: get(idxCategory),
      brand: get(idxBrand),
      variant: get(idxVariant),
      sku: get(idxSku),
      hsnCode: get(idxHsn),
      costPrice: get(idxCost),
      stockQuantity: get(idxStock),
      unit: (get(idxUnit).trim() as '' | ProductUnit) || '',
      description: get(idxDesc),
      imageUrl: get(idxImg),
    };

    const validated = validateProductDraft(draft);
    if (!validated.valid || !validated.payload) {
      const reason = Object.values(validated.errors).filter(Boolean).join(' ');
      invalidRows.push({
        rowNumber: r + 1,
        barcode: sanitizeBarcode(draft.barcode),
        reason: reason || 'Invalid product row.',
      });
      continue;
    }

    if (seenBarcodes.has(validated.payload.barcode)) {
      invalidRows.push({
        rowNumber: r + 1,
        barcode: validated.payload.barcode,
        reason: 'Duplicate barcode within CSV file.',
      });
      continue;
    }

    seenBarcodes.add(validated.payload.barcode);
    validRows.push(validated.payload);
  }

  return { validRows, invalidRows };
}
