import { describe, expect, it } from 'vitest';
import {
  createEmptyDraft,
  parseProductsCsv,
  productsToCsv,
  productsToExcelXml,
  sanitizeText,
  validateProductDraft,
} from '@/lib/productValidation';
import type { Product } from '@/types/product';

describe('Product validation, sanitization, and CSV/Excel helpers', () => {
  it('sanitizes HTML tags and control characters and trims strings', () => {
    expect(sanitizeText('  <b>Tata\u0007 Salt</b>  ', 100)).toBe('Tata Salt');
    expect(sanitizeText('   ', 100)).toBeNull();
  });

  it('blocks missing mandatory fields and invalid prices, while allowing empty optional fields', () => {
    const empty = createEmptyDraft('8901000000001');
    const missingRes = validateProductDraft(empty);
    expect(missingRes.valid).toBe(false);
    expect(missingRes.errors.name).toMatch(/at least 2/i);
    expect(missingRes.errors.price).toMatch(/required/i);

    const badPrice = validateProductDraft({
      ...empty,
      name: 'Cotton Shirt',
      price: '0',
      gstPreset: '5',
    });
    expect(badPrice.valid).toBe(false);
    expect(badPrice.errors.price).toMatch(/greater than/i);

    const tooManyDecimals = validateProductDraft({
      ...empty,
      name: 'Cotton Shirt',
      price: '199.999',
      gstPreset: '5',
    });
    expect(tooManyDecimals.valid).toBe(false);
    expect(tooManyDecimals.errors.price).toMatch(/2 decimals/i);

    const validMinimal = validateProductDraft({
      ...empty,
      name: '  Cotton Shirt  ',
      price: '499.50',
      gstPreset: 'custom',
      customGst: '7.5',
    });
    expect(validMinimal.valid).toBe(true);
    expect(validMinimal.payload?.name).toBe('Cotton Shirt');
    expect(validMinimal.payload?.price).toBe(499.5);
    expect(validMinimal.payload?.gst_percent).toBe(7.5);
    expect(validMinimal.payload?.category).toBeNull();
  });

  it('exports CSV with formula-injection protection and Excel XML, and parses CSV imports', () => {
    const products: Product[] = [
      {
        id: '1',
        barcode: '8901234567890',
        name: '=EvilName',
        price: 120,
        gst_percent: 5,
        price_includes_gst: true,
        category: 'Grocery',
        brand: 'Amul',
        variant: '500g',
        sku: 'SKU-1',
        hsn_code: '0405',
        cost_price: 100,
        stock_quantity: 12,
        unit: 'pcs',
        description: null,
        image_url: null,
        created_at: '2026-12-20T00:00:00.000Z',
        updated_at: '2026-12-20T00:00:00.000Z',
      },
    ];

    const csv = productsToCsv(products);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(`"'=EvilName"`);

    const xml = productsToExcelXml(products);
    expect(xml).toContain('<Worksheet ss:Name="Products">');
    expect(xml).toContain('8901234567890');

    const imported = parseProductsCsv(
      [
        'barcode,name,price,gst_percent,price_includes_gst,category',
        '890111,Kurta Cotton,799,5,true,Clothes',
        '890111,Duplicate Row,500,5,true,Clothes',
        '890222,A,100,5,true,Grocery',
      ].join('\n'),
    );
    expect(imported.validRows).toHaveLength(1);
    expect(imported.validRows[0]?.name).toBe('Kurta Cotton');
    expect(imported.invalidRows).toHaveLength(2);
  });
});
