import { describe, expect, it } from 'vitest';
import { parseScannedPayload } from '@/lib/smartParser';

describe('smartParser', () => {
  it('parses WiFi QR payloads with escaped characters and exposes copy actions', () => {
    const res = parseScannedPayload('WIFI:T:WPA;S:Lab\\;WiFi;P:pass\\:123;H:true;;', 'QR_CODE');
    expect(res.kind).toBe('wifi');
    expect(res.fields.find((f) => f.label === 'Network (SSID)')?.value).toBe('Lab;WiFi');
    expect(res.fields.find((f) => f.label === 'Password')?.value).toBe('pass:123');
    expect(res.actions.some((a) => a.id === 'copy-pass')).toBe(true);
  });

  it('parses vCard and VEVENT into download .vcf / .ics actions', () => {
    const vcard = parseScannedPayload('BEGIN:VCARD\nVERSION:3.0\nFN:Taha K\nTEL:+911234567890\nEND:VCARD');
    expect(vcard.kind).toBe('vcard');
    expect(vcard.actions.find((a) => a.kind === 'download-vcf')?.filename).toBe('taha-k.vcf');

    const event = parseScannedPayload('BEGIN:VEVENT\nSUMMARY:Stock Check\nDTSTART:20261221T100000Z\nEND:VEVENT');
    expect(event.kind).toBe('event');
    expect(event.actions.find((a) => a.kind === 'download-ics')?.fileContent).toContain('BEGIN:VCALENDAR');
  });

  it('parses URL, email, SMS, phone, geo, retail product codes, and plain text', () => {
    expect(parseScannedPayload('https://barcode.example.com').kind).toBe('url');
    expect(parseScannedPayload('mailto:ops@example.com').kind).toBe('email');
    expect(parseScannedPayload('SMSTO:+9111223344:Hello').kind).toBe('sms');
    expect(parseScannedPayload('tel:+9111223344').kind).toBe('phone');
    expect(parseScannedPayload('geo:28.6139,77.2090').kind).toBe('geo');

    const prod = parseScannedPayload('4006381333931', 'EAN_13');
    expect(prod.kind).toBe('product');
    expect(prod.actions.some((a) => a.href?.includes('openfoodfacts.org'))).toBe(true);

    expect(parseScannedPayload('Plain warehouse note').kind).toBe('text');
  });
});
