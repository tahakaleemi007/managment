import JsBarcode from 'jsbarcode';
import { computeGs1CheckDigit, validate1DBarcode } from '@/lib/checkDigits';

/**
 * Generates a 13-digit in-store EAN-13 candidate starting with prefix "200"
 * followed by 9 digits and a valid GS1 Modulo-10 check digit.
 */
export function generateInStoreEan13Candidate(): string {
  let body = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(9);
    crypto.getRandomValues(buf);
    for (let i = 0; i < 9; i += 1) {
      body += String(buf[i]! % 10);
    }
  } else {
    for (let i = 0; i < 9; i += 1) {
      body += String(Math.floor(Math.random() * 10));
    }
  }
  const twelve = `200${body}`;
  return `${twelve}${computeGs1CheckDigit(twelve)}`;
}

/**
 * Generates a unique EAN-13 barcode by checking against the database.
 */
export async function generateUniqueStoreEan13(
  isTaken: (barcode: string) => Promise<boolean>,
  maxAttempts = 10,
): Promise<string> {
  for (let i = 0; i < maxAttempts; i += 1) {
    const candidate = generateInStoreEan13Candidate();
    const exists = await isTaken(candidate);
    if (!exists) {
      return candidate;
    }
  }
  throw new Error('Could not generate a unique barcode after multiple attempts. Try again.');
}

/**
 * Non-blocking check-digit validation for numeric EAN-13, EAN-8, and UPC-A codes.
 * Returns a warning string if invalid, or null if valid / not applicable.
 */
export function getBarcodeCheckDigitWarning(rawBarcode: string): string | null {
  const code = rawBarcode.trim();
  if (!/^\d+$/.test(code)) return null;

  if (code.length === 13) {
    const res = validate1DBarcode('EAN13', code);
    return res.valid ? null : `Warning: ${res.error ?? 'Invalid EAN-13 check digit.'}`;
  }
  if (code.length === 8) {
    const res = validate1DBarcode('EAN8', code);
    return res.valid ? null : `Warning: ${res.error ?? 'Invalid EAN-8 check digit.'}`;
  }
  if (code.length === 12) {
    const res = validate1DBarcode('UPC', code);
    return res.valid ? null : `Warning: ${res.error ?? 'Invalid UPC-A check digit.'}`;
  }
  return null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Opens the browser print dialog with a clean black-on-white barcode label
 * containing only the barcode SVG, product name, and price.
 */
export function printBarcodeLabel(params: {
  barcode: string;
  productName: string;
  priceLabel: string;
}): void {
  const { barcode, productName, priceLabel } = params;
  const svgNode = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try {
    JsBarcode(svgNode, barcode, {
      format: /^\d{13}$/.test(barcode) ? 'EAN13' : 'CODE128',
      lineColor: '#000000',
      background: '#ffffff',
      width: 2,
      height: 64,
      margin: 8,
      displayValue: true,
      fontSize: 14,
    });
  } catch {
    // Fallback text if SVG rendering fails
  }
  const svgMarkup = svgNode.outerHTML;
  const safeName = escapeHtml(productName.trim() || 'Product');
  const safePrice = escapeHtml(priceLabel);

  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Print Label</title>
    <style>
      @page { margin: 8mm; }
      body {
        margin: 0;
        padding: 16px;
        font-family: system-ui, -apple-system, sans-serif;
        color: #000;
        background: #fff;
        display: flex;
        justify-content: center;
      }
      .label {
        border: 1px dashed #94a3b8;
        padding: 12px 16px;
        text-align: center;
        max-width: 280px;
      }
      .name { font-size: 14px; font-weight: 700; margin: 0 0 4px; }
      .price { font-size: 16px; font-weight: 700; margin: 0 0 8px; }
      svg { max-width: 100%; height: auto; }
    </style>
  </head>
  <body>
    <div class="label">
      <p class="name">${safeName}</p>
      ${safePrice ? `<p class="price">${safePrice}</p>` : ''}
      ${svgMarkup}
    </div>
  </body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  try {
    const doc = iframe.contentWindow?.document;
    if (doc && iframe.contentWindow) {
      doc.open();
      doc.write(html);
      doc.close();
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      cleanup();
      return;
    }
  } catch {
    // Fall back to window.print if iframe printing is blocked
  }

  cleanup();
  window.print();
}
