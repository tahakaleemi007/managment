import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScannerView } from '@/features/scanner/ScannerView';
import * as feedback from '@/lib/feedback';
import * as productsApi from '@/lib/productsApi';
import type { Product } from '@/types/product';

const mockStart = vi.fn();
const mockStop = vi.fn().mockResolvedValue(undefined);
const mockClear = vi.fn();

vi.mock('html5-qrcode', () => ({
  Html5QrcodeSupportedFormats: {
    QR_CODE: 0,
    DATA_MATRIX: 1,
    AZTEC: 2,
    PDF_417: 3,
    EAN_13: 4,
    EAN_8: 5,
    UPC_A: 6,
    UPC_E: 7,
    CODE_128: 8,
    CODE_39: 9,
    CODE_93: 10,
    ITF: 11,
    CODABAR: 12,
  },
  Html5Qrcode: Object.assign(
    vi.fn(function MockHtml5Qrcode() {
      return {
        isScanning: false,
        start: mockStart,
        stop: mockStop,
        clear: mockClear,
        getRunningTrackCapabilities: vi.fn(() => ({})),
      };
    }),
    {
      getCameras: vi.fn().mockResolvedValue([]),
    },
  ),
}));

const sampleProduct: Product = {
  id: 'prod-1',
  barcode: '8901491101837',
  name: 'Classic Salted Chips',
  price: 20,
  gst_percent: 12,
  price_includes_gst: true,
  category: 'Grocery',
  brand: 'Lays',
  variant: '52g',
  sku: null,
  hsn_code: null,
  cost_price: null,
  stock_quantity: 24,
  unit: 'pcs',
  description: null,
  image_url: null,
  created_at: '2026-12-20T00:00:00.000Z',
  updated_at: '2026-12-20T00:00:00.000Z',
};

function renderScannerView(overrides: Partial<React.ComponentProps<typeof ScannerView>> = {}) {
  return render(
    <ScannerView
      defaultCamera="environment"
      soundEnabled={true}
      vibrationEnabled={true}
      billItems={[]}
      onToggleSound={vi.fn()}
      onScanRecorded={vi.fn()}
      onAddToBill={vi.fn()}
      onUpdateBillQty={vi.fn()}
      onClearBill={vi.fn()}
      {...overrides}
    />,
  );
}

describe('Scanner product lookup and registration flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockStart.mockReset().mockResolvedValue(undefined);
    mockStop.mockReset().mockResolvedValue(undefined);
    mockClear.mockReset();
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn() },
      configurable: true,
    });
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('opens Register Product form with locked barcode + Open Food Facts prefill for a new barcode', async () => {
    vi.spyOn(productsApi, 'getProductByBarcode').mockResolvedValue(null);
    vi.spyOn(productsApi, 'lookupOpenFoodFacts').mockResolvedValue({
      source: 'openfoodfacts',
      name: 'Organic Green Tea',
      brand: 'Tetley',
    });
    const createSpy = vi.spyOn(productsApi, 'createProduct').mockResolvedValue({
      ...sampleProduct,
      id: 'prod-new',
      barcode: '8909998887771',
      name: 'Organic Green Tea',
      price: 150,
      gst_percent: 5,
    });

    renderScannerView();

    fireEvent.change(screen.getByLabelText(/Manual barcode entry/i), {
      target: { value: '8909998887771' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lookup/i }));

    const barcodeInput = await screen.findByLabelText(/Barcode \*/i);
    expect(barcodeInput).toHaveValue('8909998887771');
    expect(barcodeInput).toHaveAttribute('readonly');

    await waitFor(() => {
      expect(screen.getByLabelText(/Product Name \*/i)).toHaveValue('Organic Green Tea');
    });

    fireEvent.change(screen.getByLabelText(/Price \(₹\) \*/i), { target: { value: '150' } });
    fireEvent.change(screen.getByLabelText(/GST % \*/i), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/Product found in inventory/i)).toBeInTheDocument();
  });

  it('shows ProductCard with Edit, Add to bill/list, and Scan next when barcode exists', async () => {
    vi.spyOn(productsApi, 'getProductByBarcode').mockResolvedValue(sampleProduct);
    const onAddToBill = vi.fn();

    renderScannerView({ onAddToBill });

    fireEvent.change(screen.getByLabelText(/Manual barcode entry/i), {
      target: { value: sampleProduct.barcode },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lookup/i }));

    expect(await screen.findByText('Classic Salted Chips')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add to bill\/list/i }));
    expect(onAddToBill).toHaveBeenCalledWith(sampleProduct);

    expect(screen.getByRole('button', { name: /Edit/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Scan next/i })).toBeInTheDocument();
  });

  it('blocks missing mandatory fields and invalid price with inline errors', async () => {
    vi.spyOn(productsApi, 'getProductByBarcode').mockResolvedValue(null);
    vi.spyOn(productsApi, 'lookupOpenFoodFacts').mockResolvedValue(null);
    const createSpy = vi.spyOn(productsApi, 'createProduct');

    renderScannerView();

    fireEvent.change(screen.getByLabelText(/Manual barcode entry/i), {
      target: { value: '12345678' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lookup/i }));

    await screen.findByRole('heading', { name: /Register Product/i });

    // Submit with missing name and price
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));
    expect(await screen.findByText(/Product name must be at least 2 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/Price is required/i)).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    // Enter valid name but invalid price (0)
    fireEvent.change(screen.getByLabelText(/Product Name \*/i), {
      target: { value: 'Blue Denim Jeans' },
    });
    fireEvent.change(screen.getByLabelText(/Price \(₹\) \*/i), {
      target: { value: '0' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));
    expect(await screen.findByText(/Price must be greater than ₹0/i)).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('handles duplicate barcode error and opens the existing product', async () => {
    vi.spyOn(productsApi, 'getProductByBarcode').mockResolvedValue(null);
    vi.spyOn(productsApi, 'lookupOpenFoodFacts').mockResolvedValue(null);
    vi.spyOn(productsApi, 'createProduct').mockRejectedValue(
      new productsApi.DuplicateBarcodeError(sampleProduct.barcode, sampleProduct),
    );

    renderScannerView();

    fireEvent.change(screen.getByLabelText(/Manual barcode entry/i), {
      target: { value: sampleProduct.barcode },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lookup/i }));

    await screen.findByRole('heading', { name: /Register Product/i });
    fireEvent.change(screen.getByLabelText(/Product Name \*/i), {
      target: { value: 'Duplicate Chips' },
    });
    fireEvent.change(screen.getByLabelText(/Price \(₹\) \*/i), {
      target: { value: '20' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));

    const openBtn = await screen.findByRole('button', {
      name: /Open existing product \(Classic Salted Chips\)/i,
    });
    fireEvent.click(openBtn);

    expect(await screen.findByText(/Product found in inventory/i)).toBeInTheDocument();
    expect(screen.getByText('Classic Salted Chips')).toBeInTheDocument();
  });

  it('handles camera permission denied and keeps manual entry fallback available', async () => {
    mockStart.mockRejectedValueOnce(new Error('NotAllowedError: Permission denied'));
    renderScannerView();

    fireEvent.click(screen.getByRole('button', { name: /Start camera/i }));

    expect(
      await screen.findByText(/Camera permission was denied/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Type barcode manually/i })).toBeInTheDocument();
  });

  it('handles offline state cleanly on lookup and allows retry', async () => {
    vi.spyOn(productsApi, 'getProductByBarcode').mockRejectedValue(
      new productsApi.OfflineDatabaseError(),
    );

    renderScannerView();

    fireEvent.change(screen.getByLabelText(/Manual barcode entry/i), {
      target: { value: '8901234567890' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lookup/i }));

    expect(await screen.findByText(/You appear to be offline/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry lookup/i })).toBeInTheDocument();
  });

  it('returns straight to scanner with toast and beep/vibration in continuous scan mode', async () => {
    vi.spyOn(productsApi, 'getProductByBarcode').mockResolvedValue(null);
    vi.spyOn(productsApi, 'lookupOpenFoodFacts').mockResolvedValue(null);
    vi.spyOn(productsApi, 'createProduct').mockResolvedValue(sampleProduct);
    const beepSpy = vi.spyOn(feedback, 'playScanBeep').mockImplementation(() => {});
    const vibeSpy = vi.spyOn(feedback, 'triggerScanVibration').mockImplementation(() => {});

    renderScannerView();

    // Enable continuous mode
    fireEvent.click(screen.getByRole('button', { name: /Single-shot/i }));
    expect(screen.getByRole('button', { name: /Continuous scan/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Manual barcode entry/i), {
      target: { value: sampleProduct.barcode },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lookup/i }));

    await screen.findByRole('heading', { name: /Register Product/i });
    fireEvent.change(screen.getByLabelText(/Product Name \*/i), {
      target: { value: sampleProduct.name },
    });
    fireEvent.change(screen.getByLabelText(/Price \(₹\) \*/i), {
      target: { value: '20' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));

    expect(
      await screen.findByText(/Saved "Classic Salted Chips"\. Ready for next scan\./i),
    ).toBeInTheDocument();
    expect(beepSpy).toHaveBeenCalled();
    expect(vibeSpy).toHaveBeenCalled();
    expect(mockStart).toHaveBeenCalled();
  });
});
