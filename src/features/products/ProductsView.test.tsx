import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductsView } from '@/features/products/ProductsView';
import * as productsApi from '@/lib/productsApi';
import type { Product } from '@/types/product';

const items: Product[] = [
  {
    id: '1',
    barcode: '8901001',
    name: 'Cotton Kurta',
    price: 999,
    gst_percent: 5,
    price_includes_gst: true,
    category: 'Clothes',
    brand: 'Fabindia',
    variant: 'M / White',
    sku: 'KUR-M-WHT',
    hsn_code: '6205',
    cost_price: 600,
    stock_quantity: 10,
    unit: 'pcs',
    description: null,
    image_url: null,
    created_at: '2026-12-20T01:00:00.000Z',
    updated_at: '2026-12-20T02:00:00.000Z',
  },
  {
    id: '2',
    barcode: '8902002',
    name: 'USB-C Fast Charger',
    price: 799,
    gst_percent: 18,
    price_includes_gst: true,
    category: 'Electronics',
    brand: 'Anker',
    variant: '20W',
    sku: null,
    hsn_code: null,
    cost_price: null,
    stock_quantity: null,
    unit: null,
    description: null,
    image_url: null,
    created_at: '2026-12-20T01:00:00.000Z',
    updated_at: '2026-12-20T03:00:00.000Z',
  },
];

describe('ProductsView inventory management', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('filters by search and category, and deletes with confirmation', async () => {
    vi.spyOn(productsApi, 'listProducts').mockResolvedValue(items);
    const deleteSpy = vi.spyOn(productsApi, 'deleteProduct').mockResolvedValue(undefined);

    render(<ProductsView billItems={[]} onAddToBill={vi.fn()} />);

    expect(await screen.findByText('Cotton Kurta')).toBeInTheDocument();
    expect(screen.getByText('USB-C Fast Charger')).toBeInTheDocument();

    // Filter by category
    fireEvent.change(screen.getByLabelText(/Filter by category/i), {
      target: { value: 'Clothes' },
    });
    expect(screen.getByText('Cotton Kurta')).toBeInTheDocument();
    expect(screen.queryByText('USB-C Fast Charger')).not.toBeInTheDocument();

    // Reset category and search by barcode
    fireEvent.change(screen.getByLabelText(/Filter by category/i), {
      target: { value: 'all' },
    });
    fireEvent.change(screen.getByLabelText(/Search products by name or barcode/i), {
      target: { value: '8902002' },
    });
    expect(screen.getByText('USB-C Fast Charger')).toBeInTheDocument();
    expect(screen.queryByText('Cotton Kurta')).not.toBeInTheDocument();

    // Delete with confirmation
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm delete/i }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('2');
    });
    expect(screen.queryByText('USB-C Fast Charger')).not.toBeInTheDocument();
  });
});
