import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductForm } from '@/components/ProductForm';
import * as productsApi from '@/lib/productsApi';
import type { Product } from '@/types/product';

let scanSuccessCb: ((text: string) => void) | null = null;
const mockStart = vi.fn();
const mockStop = vi.fn().mockResolvedValue(undefined);
const mockClear = vi.fn();
const mockApplyVideoConstraints = vi.fn().mockResolvedValue(undefined);

vi.mock('jsbarcode', () => ({
  default: vi.fn((el: SVGElement) => {
    el.setAttribute('data-rendered', 'true');
  }),
}));

vi.mock('html5-qrcode', () => ({
  Html5QrcodeSupportedFormats: {
    QR_CODE: 0,
    EAN_13: 4,
    EAN_8: 5,
    UPC_A: 6,
    UPC_E: 7,
    CODE_128: 8,
    CODE_39: 9,
  },
  Html5Qrcode: vi.fn(function MockModalQr() {
    return {
      isScanning: true,
      start: mockStart,
      stop: mockStop,
      clear: mockClear,
      applyVideoConstraints: mockApplyVideoConstraints,
      getRunningTrackCapabilities: vi.fn(() => ({ torch: true })),
    };
  }),
}));

const existingItem: Product = {
  id: 'existing-1',
  barcode: '8901234567893',
  name: 'Registered Tea',
  price: 120,
  gst_percent: 5,
  price_includes_gst: true,
  category: null,
  brand: null,
  variant: null,
  sku: null,
  hsn_code: null,
  cost_price: null,
  stock_quantity: null,
  unit: null,
  description: null,
  image_url: null,
  created_at: '2026-12-20T00:00:00.000Z',
  updated_at: '2026-12-20T00:00:00.000Z',
};

describe('ProductForm Barcode field upgrade', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    scanSuccessCb = null;
    mockStart.mockReset().mockImplementation((_cam, _cfg, onSuccess) => {
      scanSuccessCb = onSuccess as (text: string) => void;
      return Promise.resolve();
    });
    mockStop.mockReset().mockResolvedValue(undefined);
    mockClear.mockReset();
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn() },
      configurable: true,
    });
    Object.defineProperty(navigator, 'vibrate', {
      value: vi.fn(),
      configurable: true,
    });
  });

  it('scans via rear-camera modal, clears Barcode required error, vibrates, stops camera, and focuses Product Name', async () => {
    vi.spyOn(productsApi, 'getProductByBarcode').mockResolvedValue(null);

    render(<ProductForm onSaved={vi.fn()} />);

    // Trigger "Barcode is required." error first
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));
    expect(await screen.findByText(/Barcode is required/i)).toBeInTheDocument();

    // Open scan modal
    fireEvent.click(screen.getByRole('button', { name: /Scan barcode/i }));
    expect(await screen.findByRole('dialog', { name: /Scan barcode with camera/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(mockStart).toHaveBeenCalledWith(
        { facingMode: 'environment' },
        expect.any(Object),
        expect.any(Function),
        expect.any(Function),
      );
    });

    // Simulate successful scan
    act(() => {
      scanSuccessCb?.('4006381333931');
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(screen.getByLabelText(/Barcode \*/i)).toHaveValue('4006381333931');
    expect(screen.queryByText(/Barcode is required/i)).not.toBeInTheDocument();
    expect(navigator.vibrate).toHaveBeenCalledWith(100);
    expect(mockStop).toHaveBeenCalled();
    expect(screen.getByLabelText(/Product Name \*/i)).toHaveFocus();
  });

  it('shows friendly camera error on permission denied and stops camera on Cancel', async () => {
    mockStart.mockRejectedValueOnce(new Error('NotAllowedError: Permission denied'));
    render(<ProductForm onSaved={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /Scan barcode/i }));
    expect(await screen.findByText(/Camera permission was denied/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(mockStop).toHaveBeenCalled();
  });

  it('generates a unique 200-prefixed EAN-13, renders SVG preview, and supports Print label', async () => {
    const lookupSpy = vi.spyOn(productsApi, 'getProductByBarcode').mockResolvedValue(null);
    render(<ProductForm onSaved={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /Generate barcode/i }));

    await waitFor(() => {
      const val = (screen.getByLabelText(/Barcode \*/i) as HTMLInputElement).value;
      expect(val).toMatch(/^200\d{10}$/);
    });
    expect(lookupSpy).toHaveBeenCalled();
    expect(await screen.findByLabelText(/Generated barcode preview 200/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Print label/i })).toBeInTheDocument();
  });

  it('shows "This barcode is already registered" for duplicates and non-blocking warning for bad check digit', async () => {
    const lookupSpy = vi.spyOn(productsApi, 'getProductByBarcode').mockImplementation(async (code) => {
      return code === existingItem.barcode ? existingItem : null;
    });
    const createSpy = vi.spyOn(productsApi, 'createProduct').mockResolvedValue({
      ...existingItem,
      id: 'new-1',
      barcode: '4006381333939',
    });

    render(<ProductForm onSaved={vi.fn()} onOpenExisting={vi.fn()} />);

    const barcodeInput = screen.getByLabelText(/Barcode \*/i);
    fireEvent.change(barcodeInput, { target: { value: existingItem.barcode } });

    expect(
      await screen.findByText(/This barcode is already registered/i, {}, { timeout: 2000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open existing product/i })).toBeInTheDocument();

    // Now enter an invalid check-digit EAN-13 that is not registered -> warning only, save succeeds
    fireEvent.change(barcodeInput, { target: { value: '4006381333939' } });
    expect(await screen.findByText(/Warning: Invalid EAN-13 check digit/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(lookupSpy).toHaveBeenCalledWith('4006381333939');
    });

    fireEvent.change(screen.getByLabelText(/Product Name \*/i), {
      target: { value: 'Custom Pack' },
    });
    fireEvent.change(screen.getByLabelText(/Price \(₹\) \*/i), {
      target: { value: '99' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
    });
  });
});
