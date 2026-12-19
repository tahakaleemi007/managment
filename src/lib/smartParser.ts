import type { ParsedScanResult, SmartAction } from '@/types/barcode';

function unescapeWifi(value: string): string {
  return value.replace(/\\([\\;,:"])/g, '$1');
}

function parseWifi(raw: string): ParsedScanResult | null {
  if (!/^WIFI:/i.test(raw)) return null;
  const body = raw.slice(5);
  const parts: string[] = [];
  let buf = '';
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]!;
    if (ch === '\\' && i + 1 < body.length) {
      buf += ch + body[i + 1]!;
      i += 1;
    } else if (ch === ';') {
      if (buf) parts.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf) parts.push(buf);

  const map: Record<string, string> = {};
  for (const part of parts) {
    const idx = part.indexOf(':');
    if (idx > 0) {
      map[part.slice(0, idx).toUpperCase()] = unescapeWifi(part.slice(idx + 1));
    }
  }

  const ssid = map.S ?? '';
  const password = map.P ?? '';
  const security = map.T ?? 'nopass';
  const hidden = map.H === 'true' ? 'Yes' : 'No';

  const actions: SmartAction[] = [];
  if (password) {
    actions.push({ id: 'copy-pass', label: 'Copy Password', kind: 'copy', copyText: password });
  }
  if (ssid) {
    actions.push({ id: 'copy-ssid', label: 'Copy SSID', kind: 'copy', copyText: ssid });
  }

  return {
    kind: 'wifi',
    title: 'WiFi Network',
    fields: [
      { label: 'Network (SSID)', value: ssid || '(hidden)' },
      { label: 'Security', value: security },
      ...(password ? [{ label: 'Password', value: password, sensitive: true }] : []),
      { label: 'Hidden', value: hidden },
    ],
    actions,
  };
}

function parseVCard(raw: string): ParsedScanResult | null {
  if (!/BEGIN:VCARD/i.test(raw)) return null;
  const getField = (prefix: string) => {
    const re = new RegExp(`^${prefix}(?:;[^:]*)?:(.*)$`, 'im');
    return raw.match(re)?.[1]?.trim() ?? '';
  };

  const fn = getField('FN');
  const org = getField('ORG');
  const tel = getField('TEL');
  const email = getField('EMAIL');
  const url = getField('URL');

  const safeFile = (fn || 'contact').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const fields = [
    ...(fn ? [{ label: 'Name', value: fn }] : []),
    ...(org ? [{ label: 'Organization', value: org }] : []),
    ...(tel ? [{ label: 'Phone', value: tel }] : []),
    ...(email ? [{ label: 'Email', value: email }] : []),
    ...(url ? [{ label: 'Website', value: url }] : []),
  ];

  const actions: SmartAction[] = [
    {
      id: 'download-vcf',
      label: 'Download .vcf',
      kind: 'download-vcf',
      filename: `${safeFile || 'contact'}.vcf`,
      fileContent: raw,
    },
  ];
  if (tel) {
    actions.push({ id: 'call-vcard', label: 'Call', kind: 'link', href: `tel:${tel}` });
  }
  if (email) {
    actions.push({ id: 'mail-vcard', label: 'Email', kind: 'link', href: `mailto:${email}` });
  }

  return {
    kind: 'vcard',
    title: 'Contact Card (vCard)',
    fields: fields.length > 0 ? fields : [{ label: 'Raw vCard', value: raw }],
    actions,
  };
}

function parseEvent(raw: string): ParsedScanResult | null {
  if (!/BEGIN:VEVENT/i.test(raw)) return null;
  const getField = (name: string) => {
    const re = new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, 'im');
    return raw.match(re)?.[1]?.trim() ?? '';
  };

  const summary = getField('SUMMARY') || 'Calendar Event';
  const start = getField('DTSTART');
  const end = getField('DTEND');
  const location = getField('LOCATION');
  const wrapped = /BEGIN:VCALENDAR/i.test(raw)
    ? raw
    : `BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//Barcode Studio//EN\n${raw.trim()}\nEND:VCALENDAR`;

  const slug = summary.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'event';

  return {
    kind: 'event',
    title: 'Calendar Event',
    fields: [
      { label: 'Title', value: summary },
      ...(start ? [{ label: 'Starts', value: start }] : []),
      ...(end ? [{ label: 'Ends', value: end }] : []),
      ...(location ? [{ label: 'Location', value: location }] : []),
    ],
    actions: [
      {
        id: 'download-ics',
        label: 'Download .ics',
        kind: 'download-ics',
        filename: `${slug}.ics`,
        fileContent: wrapped,
      },
    ],
  };
}

function isProductBarcode(raw: string, format: string): boolean {
  const f = format.toUpperCase();
  if (f.includes('EAN') || f.includes('UPC')) return /^\d{8,14}$/.test(raw);
  return false;
}

export function parseScannedPayload(rawText: string, format = ''): ParsedScanResult {
  const raw = rawText.trim();

  const wifi = parseWifi(raw);
  if (wifi) return wifi;

  const vcard = parseVCard(raw);
  if (vcard) return vcard;

  const event = parseEvent(raw);
  if (event) return event;

  if (/^geo:/i.test(raw) || /maps\.google\.|google\.[^/]+\/maps|maps\.apple\.com|openstreetmap\.org/i.test(raw)) {
    const href = /^geo:/i.test(raw)
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(raw.slice(4).split('?')[0] ?? '')}`
      : raw;
    return {
      kind: 'geo',
      title: 'Location / Map Link',
      fields: [{ label: 'Coordinates / URL', value: raw }],
      actions: [{ id: 'open-maps', label: 'Open in Maps', kind: 'link', href }],
    };
  }

  if (/^mailto:/i.test(raw) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
    const href = /^mailto:/i.test(raw) ? raw : `mailto:${raw}`;
    const address = raw.replace(/^mailto:/i, '').split('?')[0] ?? raw;
    return {
      kind: 'email',
      title: 'Email Address',
      fields: [{ label: 'Address', value: address }],
      actions: [{ id: 'compose-email', label: 'Compose Email', kind: 'link', href }],
    };
  }

  if (/^(?:SMSTO:|sms:)/i.test(raw)) {
    const cleaned = raw.replace(/^SMSTO:/i, '');
    const [phone = '', ...msgParts] = cleaned.split(':');
    const body = msgParts.join(':');
    const smsHref = body ? `sms:${phone}?body=${encodeURIComponent(body)}` : `sms:${phone}`;
    return {
      kind: 'sms',
      title: 'SMS Message',
      fields: [
        { label: 'Phone', value: phone },
        ...(body ? [{ label: 'Message', value: body }] : []),
      ],
      actions: [
        { id: 'send-sms', label: 'Message', kind: 'link', href: smsHref },
        ...(phone ? [{ id: 'call-sms', label: 'Call', kind: 'link' as const, href: `tel:${phone}` }] : []),
      ],
    };
  }

  if (isProductBarcode(raw, format) || /^(?:978|979)\d{10}$/.test(raw)) {
    const isIsbn = /^(?:978|979)\d{10}$/.test(raw);
    const actions: SmartAction[] = [
      {
        id: 'off-lookup',
        label: 'Open Food Facts',
        kind: 'link',
        href: `https://world.openfoodfacts.org/product/${encodeURIComponent(raw)}`,
      },
      {
        id: 'books-lookup',
        label: isIsbn ? 'Google Books (ISBN)' : 'Google Books',
        kind: 'link',
        href: `https://www.google.com/search?tbm=bks&q=${encodeURIComponent(raw)}`,
      },
    ];
    return {
      kind: 'product',
      title: isIsbn ? 'Product / ISBN Code' : 'Retail Product Barcode',
      fields: [{ label: 'Code', value: raw }],
      actions,
    };
  }

  if (/^tel:/i.test(raw) || /^\+?[\d][\d\s().-]{6,16}\d$/.test(raw)) {
    const phone = raw.replace(/^tel:/i, '').trim();
    return {
      kind: 'phone',
      title: 'Phone Number',
      fields: [{ label: 'Number', value: phone }],
      actions: [
        { id: 'call-phone', label: 'Call', kind: 'link', href: `tel:${phone}` },
        { id: 'msg-phone', label: 'Message', kind: 'link', href: `sms:${phone}` },
      ],
    };
  }

  if (/^https?:\/\//i.test(raw)) {
    return {
      kind: 'url',
      title: 'Web Link (URL)',
      fields: [{ label: 'URL', value: raw }],
      actions: [{ id: 'open-url', label: 'Open Link', kind: 'link', href: raw }],
    };
  }

  return {
    kind: 'text',
    title: 'Plain Text',
    fields: [{ label: 'Text', value: raw }],
    actions: [
      { id: 'copy-text', label: 'Copy', kind: 'copy', copyText: raw },
      {
        id: 'search-web',
        label: 'Search Web',
        kind: 'link',
        href: `https://www.google.com/search?q=${encodeURIComponent(raw)}`,
      },
    ],
  };
}
