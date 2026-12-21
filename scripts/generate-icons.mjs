import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function renderIconPng(size, { maskable = false } = {}) {
  const pixels = Buffer.alloc(size * (size * 4 + 1));
  const bg = [15, 23, 42, 255]; // #0f172a
  const cyan = [56, 189, 248, 255]; // #38bdf8
  const white = [248, 250, 252, 255]; // #f8fafc

  const pad = maskable ? 0.2 : 0.14;
  const inset = size * pad;
  const span = size - inset * 2;
  const cell = span / 10;

  function setPixel(x, y, rgba) {
    const rowStart = y * (size * 4 + 1) + 1;
    const idx = rowStart + x * 4;
    pixels[idx] = rgba[0];
    pixels[idx + 1] = rgba[1];
    pixels[idx + 2] = rgba[2];
    pixels[idx + 3] = rgba[3];
  }

  for (let y = 0; y < size; y += 1) {
    pixels[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x += 1) {
      setPixel(x, y, bg);
    }
  }

  function fillRect(gx, gy, gw, gh, rgba) {
    const x0 = Math.max(0, Math.round(inset + gx * cell));
    const y0 = Math.max(0, Math.round(inset + gy * cell));
    const x1 = Math.min(size, Math.round(inset + (gx + gw) * cell));
    const y1 = Math.min(size, Math.round(inset + (gy + gh) * cell));
    for (let y = y0; y < y1; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        setPixel(x, y, rgba);
      }
    }
  }

  function drawFinder(gx, gy, rgba) {
    fillRect(gx, gy, 3.4, 0.7, rgba);
    fillRect(gx, gy + 2.7, 3.4, 0.7, rgba);
    fillRect(gx, gy, 0.7, 3.4, rgba);
    fillRect(gx + 2.7, gy, 0.7, 3.4, rgba);
    fillRect(gx + 1.15, gy + 1.15, 1.1, 1.1, rgba);
  }

  drawFinder(0.3, 0.3, cyan);
  drawFinder(6.3, 0.3, white);
  drawFinder(0.3, 6.3, white);

  // 1D barcode bars in bottom-right quadrant
  fillRect(5.8, 5.8, 0.7, 3.9, cyan);
  fillRect(7.0, 5.8, 0.45, 3.9, white);
  fillRect(7.9, 5.8, 0.8, 3.9, cyan);
  fillRect(9.1, 5.8, 0.55, 3.9, white);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public', { recursive: true });
writeFileSync('public/favicon-16x16.png', renderIconPng(16));
writeFileSync('public/favicon-32x32.png', renderIconPng(32));
writeFileSync('public/pwa-192x192.png', renderIconPng(192));
writeFileSync('public/pwa-512x512.png', renderIconPng(512));
writeFileSync('public/pwa-maskable-512x512.png', renderIconPng(512, { maskable: true }));
writeFileSync('public/apple-touch-icon.png', renderIconPng(180));
console.log('Generated PWA and favicon PNG icons in public/');
