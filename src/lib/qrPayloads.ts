import type { QrTemplateType } from '@/types/barcode';

function escapeWifiField(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

function toIcsTimestamp(localInput: string): string {
  if (!localInput) return '';
  const date = new Date(localInput);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}00Z`
  );
}

export type QrFieldsState = Record<string, string | boolean>;

export function getDefaultQrFields(type: QrTemplateType): QrFieldsState {
  switch (type) {
    case 'text':
      return { text: 'Hello from Barcode Studio' };
    case 'url':
      return { url: 'https://example.com' };
    case 'wifi':
      return { ssid: 'Office-WiFi', password: '', security: 'WPA', hidden: false };
    case 'email':
      return { to: 'hello@example.com', subject: '', body: '' };
    case 'phone':
      return { phone: '+919876543210' };
    case 'sms':
      return { phone: '+919876543210', message: 'Hi!' };
    case 'vcard':
      return {
        firstName: 'Aarav',
        lastName: 'Sharma',
        org: 'Supply Operations',
        title: 'Warehouse Lead',
        phone: '+919876543210',
        email: 'aarav@example.com',
        url: '',
        address: '',
      };
    case 'event':
      return {
        summary: 'Inventory Audit',
        start: '2026-12-21T10:00',
        end: '2026-12-21T11:00',
        location: 'Warehouse A',
        description: '',
      };
    case 'geo':
      return { lat: '28.6139', lng: '77.2090', label: 'New Delhi' };
    case 'upi':
      return {
        pa: 'merchant@upi',
        pn: 'Barcode Studio Store',
        am: '',
        cu: 'INR',
        tn: 'Order payment',
      };
  }
}

export function buildQrPayload(
  type: QrTemplateType,
  fields: QrFieldsState,
): { payload: string; error?: string; label: string } {
  const str = (key: string) => String(fields[key] ?? '').trim();

  switch (type) {
    case 'text': {
      const text = str('text');
      return text
        ? { payload: text, label: text.slice(0, 40) }
        : { payload: '', error: 'Enter text to encode.', label: 'Text' };
    }

    case 'url': {
      let url = str('url');
      if (!url) return { payload: '', error: 'Enter a URL.', label: 'URL' };
      if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(url)) {
        url = `https://${url}`;
      }
      try {
        new URL(url);
        return { payload: url, label: url.slice(0, 48) };
      } catch {
        return { payload: '', error: 'Enter a valid URL (e.g. https://example.com).', label: 'URL' };
      }
    }

    case 'wifi': {
      const ssid = str('ssid');
      const password = String(fields.password ?? '');
      const security = str('security') || 'WPA';
      const hidden = Boolean(fields.hidden);
      if (!ssid) return { payload: '', error: 'WiFi network name (SSID) is required.', label: 'WiFi' };
      if (security !== 'nopass' && !password) {
        return { payload: '', error: 'Password is required for WPA/WEP networks.', label: `WiFi: ${ssid}` };
      }
      const hiddenPart = hidden ? 'H:true;' : '';
      const passPart = security === 'nopass' ? '' : `P:${escapeWifiField(password)};`;
      return {
        payload: `WIFI:T:${security};S:${escapeWifiField(ssid)};${passPart}${hiddenPart};`,
        label: `WiFi: ${ssid}`,
      };
    }

    case 'email': {
      const to = str('to');
      if (!to || !to.includes('@')) {
        return { payload: '', error: 'Enter a valid recipient email.', label: 'Email' };
      }
      const params = new URLSearchParams();
      if (str('subject')) params.set('subject', str('subject'));
      if (str('body')) params.set('body', str('body'));
      const qs = params.toString();
      return { payload: qs ? `mailto:${to}?${qs}` : `mailto:${to}`, label: to };
    }

    case 'phone': {
      const phone = str('phone');
      if (!phone || !/^[+\d()\s-]{3,}$/.test(phone)) {
        return { payload: '', error: 'Enter a valid phone number.', label: 'Phone' };
      }
      const clean = phone.replace(/[\s()-]/g, '');
      return { payload: `tel:${clean}`, label: clean };
    }

    case 'sms': {
      const phone = str('phone').replace(/[\s()-]/g, '');
      const message = str('message');
      if (!phone) return { payload: '', error: 'Phone number is required.', label: 'SMS' };
      return { payload: `SMSTO:${phone}:${message}`, label: `SMS ${phone}` };
    }

    case 'vcard': {
      const firstName = str('firstName');
      const lastName = str('lastName');
      const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
      if (!fullName) {
        return { payload: '', error: 'First or last name is required.', label: 'vCard' };
      }
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `N:${lastName};${firstName};;;`,
        `FN:${fullName}`,
      ];
      if (str('org')) lines.push(`ORG:${str('org')}`);
      if (str('title')) lines.push(`TITLE:${str('title')}`);
      if (str('phone')) lines.push(`TEL;TYPE=CELL:${str('phone')}`);
      if (str('email')) lines.push(`EMAIL:${str('email')}`);
      if (str('url')) lines.push(`URL:${str('url')}`);
      if (str('address')) lines.push(`ADR:;;${str('address')};;;;`);
      lines.push('END:VCARD');
      return { payload: lines.join('\n'), label: fullName };
    }

    case 'event': {
      const summary = str('summary');
      const dtStart = toIcsTimestamp(str('start'));
      const dtEnd = toIcsTimestamp(str('end'));
      if (!summary) return { payload: '', error: 'Event title is required.', label: 'Event' };
      if (!dtStart) return { payload: '', error: 'Valid start date/time is required.', label: summary };
      const lines = ['BEGIN:VEVENT', `SUMMARY:${summary}`, `DTSTART:${dtStart}`];
      if (dtEnd) lines.push(`DTEND:${dtEnd}`);
      if (str('location')) lines.push(`LOCATION:${str('location')}`);
      if (str('description')) lines.push(`DESCRIPTION:${str('description')}`);
      lines.push('END:VEVENT');
      return { payload: lines.join('\n'), label: summary };
    }

    case 'geo': {
      const lat = Number(str('lat'));
      const lng = Number(str('lng'));
      if (
        str('lat') === '' ||
        str('lng') === '' ||
        Number.isNaN(lat) ||
        Number.isNaN(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return { payload: '', error: 'Enter valid latitude (-90..90) and longitude (-180..180).', label: 'Geo' };
      }
      const label = str('label');
      const payload = label
        ? `geo:${lat},${lng}?q=${lat},${lng}(${encodeURIComponent(label)})`
        : `geo:${lat},${lng}`;
      return { payload, label: label || `${lat}, ${lng}` };
    }

    case 'upi': {
      const pa = str('pa');
      const pn = str('pn');
      const am = str('am');
      const cu = str('cu') || 'INR';
      const tn = str('tn');
      if (!pa || !pa.includes('@')) {
        return { payload: '', error: 'Enter a valid UPI ID (e.g. name@bank).', label: 'UPI' };
      }
      if (am && (Number.isNaN(Number(am)) || Number(am) <= 0)) {
        return { payload: '', error: 'Amount must be a positive number.', label: `UPI: ${pa}` };
      }
      const params = new URLSearchParams();
      params.set('pa', pa);
      if (pn) params.set('pn', pn);
      if (am) params.set('am', am);
      params.set('cu', cu);
      if (tn) params.set('tn', tn);
      return { payload: `upi://pay?${params.toString()}`, label: `UPI: ${pn || pa}` };
    }
  }
}
