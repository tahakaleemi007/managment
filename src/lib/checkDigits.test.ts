import { describe, expect, it } from 'vitest';
import { computeGs1CheckDigit, validate1DBarcode } from '@/lib/checkDigits';

describe('checkDigits & 1D barcode validation', () => {
  it('computes accurate GS1 check digits for EAN-13, EAN-8, UPC-A, and ITF-14', () => {
    expect(computeGs1CheckDigit('400638133393')).toBe('1');
    expect(computeGs1CheckDigit('9638507')).toBe('4');
    expect(computeGs1CheckDigit('03600029145')).toBe('2');
    expect(computeGs1CheckDigit('1001234567890')).toBe('2');
  });

  it('auto-appends check digit when payload is 1 digit short', () => {
    const ean13 = validate1DBarcode('EAN13', '400638133393');
    expect(ean13).toEqual({ valid: true, normalized: '4006381333931', checkDigit: '1' });

    const upc = validate1DBarcode('UPC', '03600029145');
    expect(upc).toEqual({ valid: true, normalized: '036000291452', checkDigit: '2' });
  });

  it('rejects wrong lengths, invalid check digits, and illegal characters', () => {
    expect(validate1DBarcode('EAN13', '4006381333939').valid).toBe(false);
    expect(validate1DBarcode('EAN8', '12345').valid).toBe(false);
    expect(validate1DBarcode('CODE39', 'bad_lower*').valid).toBe(false);
    expect(validate1DBarcode('CODE128', 'हिंदी').valid).toBe(false);
    expect(validate1DBarcode('codabar', '123456')).toEqual({ valid: true, normalized: 'A123456A' });
  });
});
