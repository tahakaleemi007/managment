import type { Barcode1DType } from '@/types/barcode';

export interface ValidationResult {
  valid: boolean;
  normalized: string;
  checkDigit?: string;
  error?: string;
}

/**
 * GS1 Modulo-10 check digit calculation (used by EAN-13, EAN-8, UPC-A, and ITF-14).
 * Weights right-to-left starting at x3, then x1, alternating.
 */
export function computeGs1CheckDigit(payloadDigits: string): string {
  let sum = 0;
  for (let i = payloadDigits.length - 1, pos = 0; i >= 0; i -= 1, pos += 1) {
    const digit = Number(payloadDigits[i]);
    sum += digit * (pos % 2 === 0 ? 3 : 1);
  }
  return String((10 - (sum % 10)) % 10);
}

const ASCII_RE = /^[\x20-\x7E]+$/;
const CODE39_RE = /^[0-9A-Z\-. $/+%]+$/;
const CODABAR_FULL_RE = /^[A-Da-d][0-9\-$:/.+]+[A-Da-d]$/;
const CODABAR_BODY_RE = /^[0-9\-$:/.+]+$/;

export function validate1DBarcode(format: Barcode1DType, rawInput: string): ValidationResult {
  const value = rawInput.trim();
  if (!value) {
    return { valid: false, normalized: '', error: 'Enter a value to encode.' };
  }

  switch (format) {
    case 'CODE128': {
      if (!ASCII_RE.test(value)) {
        return {
          valid: false,
          normalized: '',
          error: 'Code 128 supports printable ASCII characters only.',
        };
      }
      return { valid: true, normalized: value };
    }

    case 'CODE39': {
      const upper = value.toUpperCase();
      if (!CODE39_RE.test(upper)) {
        return {
          valid: false,
          normalized: '',
          error: 'Code 39 allows A–Z, 0–9, space, and - . $ / + %.',
        };
      }
      return { valid: true, normalized: upper };
    }

    case 'EAN13': {
      if (!/^\d+$/.test(value)) {
        return { valid: false, normalized: '', error: 'EAN-13 requires numeric digits (0–9) only.' };
      }
      if (value.length === 12) {
        const cd = computeGs1CheckDigit(value);
        return { valid: true, normalized: `${value}${cd}`, checkDigit: cd };
      }
      if (value.length === 13) {
        const expected = computeGs1CheckDigit(value.slice(0, 12));
        if (value[12] !== expected) {
          return {
            valid: false,
            normalized: '',
            error: `Invalid EAN-13 check digit (expected ${expected}, got ${value[12]}).`,
          };
        }
        return { valid: true, normalized: value, checkDigit: expected };
      }
      return {
        valid: false,
        normalized: '',
        error: `EAN-13 requires 12 digits (auto check digit) or 13 digits (got ${value.length}).`,
      };
    }

    case 'EAN8': {
      if (!/^\d+$/.test(value)) {
        return { valid: false, normalized: '', error: 'EAN-8 requires numeric digits (0–9) only.' };
      }
      if (value.length === 7) {
        const cd = computeGs1CheckDigit(value);
        return { valid: true, normalized: `${value}${cd}`, checkDigit: cd };
      }
      if (value.length === 8) {
        const expected = computeGs1CheckDigit(value.slice(0, 7));
        if (value[7] !== expected) {
          return {
            valid: false,
            normalized: '',
            error: `Invalid EAN-8 check digit (expected ${expected}, got ${value[7]}).`,
          };
        }
        return { valid: true, normalized: value, checkDigit: expected };
      }
      return {
        valid: false,
        normalized: '',
        error: `EAN-8 requires 7 digits (auto check digit) or 8 digits (got ${value.length}).`,
      };
    }

    case 'UPC': {
      if (!/^\d+$/.test(value)) {
        return { valid: false, normalized: '', error: 'UPC-A requires numeric digits (0–9) only.' };
      }
      if (value.length === 11) {
        const cd = computeGs1CheckDigit(value);
        return { valid: true, normalized: `${value}${cd}`, checkDigit: cd };
      }
      if (value.length === 12) {
        const expected = computeGs1CheckDigit(value.slice(0, 11));
        if (value[11] !== expected) {
          return {
            valid: false,
            normalized: '',
            error: `Invalid UPC-A check digit (expected ${expected}, got ${value[11]}).`,
          };
        }
        return { valid: true, normalized: value, checkDigit: expected };
      }
      return {
        valid: false,
        normalized: '',
        error: `UPC-A requires 11 digits (auto check digit) or 12 digits (got ${value.length}).`,
      };
    }

    case 'ITF14': {
      if (!/^\d+$/.test(value)) {
        return { valid: false, normalized: '', error: 'ITF-14 requires numeric digits (0–9) only.' };
      }
      if (value.length === 13) {
        const cd = computeGs1CheckDigit(value);
        return { valid: true, normalized: `${value}${cd}`, checkDigit: cd };
      }
      if (value.length === 14) {
        const expected = computeGs1CheckDigit(value.slice(0, 13));
        if (value[13] !== expected) {
          return {
            valid: false,
            normalized: '',
            error: `Invalid ITF-14 check digit (expected ${expected}, got ${value[13]}).`,
          };
        }
        return { valid: true, normalized: value, checkDigit: expected };
      }
      return {
        valid: false,
        normalized: '',
        error: `ITF-14 requires 13 digits (auto check digit) or 14 digits (got ${value.length}).`,
      };
    }

    case 'codabar': {
      if (CODABAR_FULL_RE.test(value)) {
        return { valid: true, normalized: value.toUpperCase() };
      }
      if (CODABAR_BODY_RE.test(value)) {
        return { valid: true, normalized: `A${value}A` };
      }
      return {
        valid: false,
        normalized: '',
        error: 'Codabar supports 0–9 and - $ : / . + (with optional A–D start/stop characters).',
      };
    }
  }
}

export const BARCODE_DEFAULT_SAMPLES: Record<Barcode1DType, string> = {
  CODE128: 'BARCODE-STUDIO-01',
  CODE39: 'INVENTORY-42',
  EAN13: '400638133393',
  EAN8: '9638507',
  UPC: '03600029145',
  ITF14: '1001234567890',
  codabar: '12345678',
};
