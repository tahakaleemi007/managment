import { describe, expect, it, vi } from 'vitest';
import {
  generateInStoreEan13Candidate,
  generateUniqueStoreEan13,
  getBarcodeCheckDigitWarning,
} from '@/lib/barcodeFieldHelpers';
import { validate1DBarcode } from '@/lib/checkDigits';

describe('barcodeFieldHelpers', () => {
  it('generates valid in-store EAN-13 codes prefixed with 200', () => {
    for (let i = 0; i < 10; i += 1) {
      const code = generateInStoreEan13Candidate();
      expect(code).toMatch(/^200\d{10}$/);
      expect(validate1DBarcode('EAN13', code).valid).toBe(true);
    }
  });

  it('retries when a generated barcode already exists in the database', async () => {
    const isTaken = vi
      .fn<(code: string) => Promise<boolean>>()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const unique = await generateUniqueStoreEan13(isTaken);
    expect(unique).toMatch(/^200\d{10}$/);
    expect(isTaken).toHaveBeenCalledTimes(2);
  });

  it('warns on invalid EAN-13, EAN-8, and UPC-A check digits without blocking non-GS1 codes', () => {
    expect(getBarcodeCheckDigitWarning('4006381333931')).toBeNull();
    expect(getBarcodeCheckDigitWarning('4006381333939')).toMatch(/Invalid EAN-13 check digit/i);
    expect(getBarcodeCheckDigitWarning('96385074')).toBeNull();
    expect(getBarcodeCheckDigitWarning('96385079')).toMatch(/Invalid EAN-8 check digit/i);
    expect(getBarcodeCheckDigitWarning('036000291452')).toBeNull();
    expect(getBarcodeCheckDigitWarning('036000291459')).toMatch(/Invalid UPC-A check digit/i);
    expect(getBarcodeCheckDigitWarning('SKU-ALPHA-128')).toBeNull();
  });
});
