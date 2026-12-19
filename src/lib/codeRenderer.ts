import JsBarcode from 'jsbarcode';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { downloadBlob } from '@/lib/storage';
import type { Barcode1DType, BarcodeStyleOptions, GeneratorMode } from '@/types/barcode';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load logo image'));
    img.src = src;
  });
}

export async function renderCodeToCanvas(
  canvas: HTMLCanvasElement,
  options: {
    mode: GeneratorMode;
    payload: string;
    barcodeType: Barcode1DType;
    style: BarcodeStyleOptions;
  },
): Promise<void> {
  const { mode, payload, barcodeType, style } = options;
  if (!payload) return;

  if (mode === 'qr') {
    const effectiveEcc = style.logoDataUrl ? 'H' : style.ecc;
    await QRCode.toCanvas(canvas, payload, {
      width: style.size,
      margin: style.margin,
      errorCorrectionLevel: effectiveEcc,
      color: {
        dark: style.fgColor,
        light: style.bgColor,
      },
    });

    if (style.logoDataUrl) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        try {
          const img = await loadImage(style.logoDataUrl);
          const boxSize = Math.round(canvas.width * 0.22);
          const x = Math.round((canvas.width - boxSize) / 2);
          const y = Math.round((canvas.height - boxSize) / 2);
          const pad = Math.max(4, Math.round(boxSize * 0.1));
          ctx.fillStyle = style.bgColor;
          ctx.fillRect(x - pad, y - pad, boxSize + pad * 2, boxSize + pad * 2);
          ctx.drawImage(img, x, y, boxSize, boxSize);
        } catch {
          // Ignore invalid logo data URL without crashing preview
        }
      }
    }
    return;
  }

  const barWidth = Math.max(1.5, Math.min(4, style.size / 140));
  const barHeight = Math.max(60, Math.round(style.size * 0.36));
  JsBarcode(canvas, payload, {
    format: barcodeType,
    lineColor: style.fgColor,
    background: style.bgColor,
    width: barWidth,
    height: barHeight,
    margin: Math.max(4, style.margin * 4),
    displayValue: style.displayValue,
    fontSize: 16,
  });
}

export async function renderCodeToSvgString(options: {
  mode: GeneratorMode;
  payload: string;
  barcodeType: Barcode1DType;
  style: BarcodeStyleOptions;
}): Promise<string> {
  const { mode, payload, barcodeType, style } = options;

  if (mode === 'qr') {
    const effectiveEcc = style.logoDataUrl ? 'H' : style.ecc;
    const rawSvg = await QRCode.toString(payload, {
      type: 'svg',
      width: style.size,
      margin: style.margin,
      errorCorrectionLevel: effectiveEcc,
      color: {
        dark: style.fgColor,
        light: style.bgColor,
      },
    });
    if (!style.logoDataUrl) return rawSvg;

    // Embed optional center logo inside SVG so vector download includes the logo
    const logoSize = Math.round(style.size * 0.22);
    const pad = Math.max(4, Math.round(logoSize * 0.1));
    const offset = Math.round((style.size - logoSize) / 2);
    const overlay =
      `<rect x="${offset - pad}" y="${offset - pad}" width="${logoSize + pad * 2}" height="${logoSize + pad * 2}" fill="${style.bgColor}" rx="4" />` +
      `<image href="${style.logoDataUrl}" x="${offset}" y="${offset}" width="${logoSize}" height="${logoSize}" preserveAspectRatio="xMidYMid meet" />`;
    return rawSvg.replace('</svg>', `${overlay}</svg>`);
  }

  const svgNode = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const barWidth = Math.max(1.5, Math.min(4, style.size / 140));
  const barHeight = Math.max(60, Math.round(style.size * 0.36));
  JsBarcode(svgNode, payload, {
    format: barcodeType,
    lineColor: style.fgColor,
    background: style.bgColor,
    width: barWidth,
    height: barHeight,
    margin: Math.max(4, style.margin * 4),
    displayValue: style.displayValue,
    fontSize: 16,
  });
  return new XMLSerializer().serializeToString(svgNode);
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not encode PNG image.'));
    }, 'image/png');
  });
}

export async function exportCodeFile(
  format: 'png' | 'svg' | 'pdf',
  filenameBase: string,
  options: {
    mode: GeneratorMode;
    payload: string;
    barcodeType: Barcode1DType;
    style: BarcodeStyleOptions;
  },
): Promise<void> {
  const safeBase = filenameBase.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'barcode';

  if (format === 'svg') {
    const svg = await renderCodeToSvgString(options);
    downloadBlob(`${safeBase}.svg`, new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    return;
  }

  const canvas = document.createElement('canvas');
  await renderCodeToCanvas(canvas, options);

  if (format === 'png') {
    const blob = await canvasToPngBlob(canvas);
    downloadBlob(`${safeBase}.png`, blob);
    return;
  }

  const dataUrl = canvas.toDataURL('image/png');
  const pdf = new jsPDF({
    orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const maxW = pageW - 96;
  const maxH = pageH - 140;
  const ratio = Math.min(maxW / canvas.width, maxH / canvas.height, 1.4);
  const drawW = canvas.width * ratio;
  const drawH = canvas.height * ratio;
  const x = (pageW - drawW) / 2;
  const y = 72;

  pdf.addImage(dataUrl, 'PNG', x, y, drawW, drawH);
  pdf.setFontSize(10);
  pdf.text(options.payload.slice(0, 96), pageW / 2, y + drawH + 24, { align: 'center' });
  pdf.save(`${safeBase}.pdf`);
}
