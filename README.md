# Barcode Studio

A fast, mobile-first, 100% browser-based offline PWA for scanning, smart-parsing, and generating QR codes and 1D barcodes.

## Features

- **Scanner (`html5-qrcode`)**: Live camera scanning (start/stop, front/back switch, torch toggle, tap-to-focus when supported), continuous or single-shot modes, audio beep + vibration feedback with mute control, and image upload / drag-and-drop decoding. Supports QR, Data Matrix, Aztec, PDF417, EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39, Code 93, ITF, and Codabar.
- **Smart Scan Actions**: Automatically detects URLs, WiFi credentials (`WIFI:...`), emails, phone numbers, SMS, vCards (`.vcf` export), Geo/Map links, Calendar events (`.ics` export), EAN/UPC/ISBN retail lookups (Open Food Facts & Google Books), and plain text.
- **Generator (`qrcode`, `jsbarcode`, `jspdf`, `jszip`)**: Guided forms for 10 QR templates (Text, URL, WiFi, Email, Phone, SMS, vCard, Calendar, Geo, UPI) and 7 1D barcode symbologies (Code 128, Code 39, EAN-13, EAN-8, UPC-A, ITF-14, Codabar) with live validation and GS1 Modulo-10 check-digit calculation. Custom colors, sizes, quiet margins, QR error correction (`L/M/Q/H`), center logo overlay, PNG/SVG/PDF/Clipboard/Share export, and bulk CSV-to-ZIP generation.
- **History & Library**: Separate searchable/filterable Scan and Generated libraries in `localStorage` with pin/favorite, CSV/JSON export, JSON import, and one-click regeneration.
- **Offline PWA**: Light/Dark theme, accessible keyboard navigation, responsive down to 360px, and service worker caching via `vite-plugin-pwa`.

## Local Development

```bash
npm install
npm run dev
```

## Verification

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
