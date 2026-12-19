import { describe, expect, it } from 'vitest';
import { buildQrPayload } from '@/lib/qrPayloads';
import { historyToCsv, parseImportedHistoryJson } from '@/lib/storage';

describe('qrPayloads & storage helpers', () => {
  it('builds structured UPI, WiFi, and Geo payloads', () => {
    const upi = buildQrPayload('upi', {
      pa: 'store@okaxis',
      pn: 'Store',
      am: '250.50',
      cu: 'INR',
      tn: 'Order 9',
    });
    expect(upi.error).toBeUndefined();
    expect(upi.payload).toContain('upi://pay?');
    expect(upi.payload).toContain('pa=store%40okaxis');

    const wifi = buildQrPayload('wifi', {
      ssid: 'Cafe;Main',
      password: 'secret',
      security: 'WPA',
      hidden: true,
    });
    expect(wifi.payload).toBe('WIFI:T:WPA;S:Cafe\\;Main;P:secret;H:true;;');

    const badGeo = buildQrPayload('geo', { lat: '120', lng: '77' });
    expect(badGeo.error).toBeDefined();
  });

  it('exports safe CSV and validates imported JSON library', () => {
    const csv = historyToCsv(
      'scans',
      [
        {
          id: '1',
          rawText: '=SUM(A1)',
          format: 'QR_CODE',
          kind: 'text',
          timestamp: '2026-12-20T00:00:00Z',
          pinned: true,
        },
      ],
      [],
    );
    expect(csv).toContain('"\'=SUM(A1)"');

    const parsed = parseImportedHistoryJson(
      JSON.stringify({
        scans: [{ id: 's1', rawText: 'hello', format: 'QR_CODE', kind: 'text' }],
        generated: [{ id: 'g1', mode: '1d', subtype: 'CODE128', payload: 'ABC-123' }],
      }),
    );
    expect(parsed.scans).toHaveLength(1);
    expect(parsed.generated).toHaveLength(1);
  });
});
