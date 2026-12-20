import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import * as authApi from '@/lib/authApi';
import * as inventoryApi from '@/lib/inventoryApi';
import * as productsApi from '@/lib/productsApi';
import type { ShopUser } from '@/types/inventory';

vi.mock('@/lib/codeRenderer', () => ({
  renderCodeToCanvas: vi.fn().mockResolvedValue(undefined),
  renderCodeToSvgString: vi.fn().mockResolvedValue('<svg></svg>'),
  canvasToPngBlob: vi.fn().mockResolvedValue(new Blob()),
  exportCodeFile: vi.fn().mockResolvedValue(undefined),
}));

const ADMIN_USER: ShopUser = {
  id: 'u-admin',
  username: 'owner',
  display_name: 'Owner',
  role: 'admin',
  active: true,
};

const STAFF_USER: ShopUser = {
  id: 'u-staff',
  username: 'cashier1',
  display_name: 'Cashier',
  role: 'staff',
  active: true,
};

describe('Barcode Studio App', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(productsApi, 'listProducts').mockResolvedValue([]);
    vi.spyOn(productsApi, 'listProductsPage').mockResolvedValue({ items: [], total: 0 });
    vi.spyOn(authApi, 'listShopAccounts').mockResolvedValue([ADMIN_USER, STAFF_USER]);
    vi.spyOn(inventoryApi, 'listBills').mockResolvedValue({ items: [], total: 0 });
    vi.spyOn(inventoryApi, 'listCreditNotes').mockResolvedValue({ items: [], total: 0 });
    vi.spyOn(inventoryApi, 'listAuditLogs').mockResolvedValue({ items: [], total: 0 });
  });

  it('toggles Light/Dark theme and navigates all Admin tabs', async () => {
    render(<App initialUser={ADMIN_USER} />);

    expect(screen.getByRole('heading', { name: /Code Scanner/i })).toBeInTheDocument();

    const themeBtn = screen.getByRole('button', { name: /Switch to dark theme/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    fireEvent.click(screen.getAllByRole('button', { name: /Products/i })[0]!);
    expect(await screen.findByRole('heading', { name: /Products Inventory/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Inventory/i })[0]!);
    expect(await screen.findByRole('heading', { name: /Inventory & Stock Control/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Reports/i })[0]!);
    expect(await screen.findByRole('heading', { name: /Reports & Analytics Dashboard/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Generator/i })[0]!);
    expect(screen.getByRole('heading', { name: /Code Generator/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /1D Barcode/i }));
    fireEvent.click(screen.getByRole('button', { name: 'EAN-13' }));
    expect(screen.getByText(/Auto check digit/i)).toBeInTheDocument();

    const valInput = screen.getByRole('textbox');
    fireEvent.change(valInput, { target: { value: '12345' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/EAN-13 requires 12 digits/i);

    fireEvent.click(screen.getAllByRole('button', { name: /History/i })[0]!);
    expect(screen.getByRole('heading', { name: /History & Library/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Settings/i })[0]!);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Settings/i })).toBeInTheDocument();
    });
  });

  it('restricts Staff role from Reports, Settings, and Stock Adjustments', async () => {
    render(<App initialUser={STAFF_USER} />);

    expect(screen.queryByRole('button', { name: /^Reports$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Settings$/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Inventory/i })[0]!);
    expect(await screen.findByRole('tab', { name: /Stock In/i })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Adjustments/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Stock-take/i })).not.toBeInTheDocument();
  });
});
